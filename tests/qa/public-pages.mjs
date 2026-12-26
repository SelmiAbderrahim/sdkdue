// Public pages: SEO head (also after JavaScript, see seo-runtime.mjs), heading outline, skip link, 44 px touch targets, the
// keyboard focus through the hand-over from the prerendered markup to the app, and the proof that SDKDue loads nothing
// from another host and stores nothing about a visitor: every request of the public, sign-in and dashboard pages goes to
// this site, and a visitor's browser holds no cookie.
//
// Guests are modelled with a fresh, cookie-less browser context.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { signIn } from './guide-session.mjs';
import { APP_VIEWS, PUBLIC_VIEWS } from './layout-rules.mjs';
import { seoRuntime } from './seo-runtime.mjs';
import { PUBLIC_PAGES } from './public-paths.mjs';

const LOCALES = ['en', 'ar', 'fr', 'de', 'es'];
const PAGES = PUBLIC_PAGES;

async function inspect(page) {
  return page.evaluate(() => {
    const attr = (selector, name) => document.head.querySelector(selector)?.getAttribute(name) ?? null;
    const visible = element => { const r = element.getBoundingClientRect(); const s = getComputedStyle(element); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    // WCAG 2.5.8 exempts links inside a sentence; everything else must reach 44 px.
    const inline = element => element.tagName === 'A' && element.closest('p') && !element.closest('nav, header, footer');
    const targets = [...document.querySelectorAll('main a[href], main button, main [role="button"], main [role="radio"], main [role="tab"], main summary, main select, main input:not([type="hidden"]), header a[href], header button, footer a[href], footer button, footer select')]
      .filter(element => visible(element) && !element.closest('[aria-hidden="true"]') && !element.classList.contains('pp-skip') && !inline(element))
      .map(element => { const r = element.getBoundingClientRect(); return { text: (element.getAttribute('aria-label') || element.textContent || element.getAttribute('href') || element.tagName).trim().slice(0, 60), width: Math.round(r.width), height: Math.round(r.height) }; })
      .filter(target => target.width < 44 || target.height < 44);
    return {
      title: document.title,
      description: attr('meta[name="description"]', 'content'),
      canonical: attr('link[rel="canonical"]', 'href'),
      ogTitle: attr('meta[property="og:title"]', 'content'),
      twitterCard: attr('meta[name="twitter:card"]', 'content'),
      robots: attr('meta[name="robots"]', 'content'),
      hreflang: [...document.head.querySelectorAll('link[rel="alternate"][hreflang]')].map(link => link.getAttribute('hreflang')).sort(),
      h1: document.querySelectorAll('h1').length,
      undersized: targets,
    };
  });
}

/**
 * Every page a visitor or an account opens asks this site only, and nothing else. A request to another host is recorded
 * even where the stack's network would refuse it. A visitor's browser holds no cookie, and its storage only the theme and
 * the language.
 */
async function oneHostOnly({ browser, origin, userPage, fail, results }) {
  const { host } = new URL(origin);
  const walk = async (page, paths, signedIn) => {
    const label = path => `${path}${signedIn ? ' (signed in)' : ''}`;
    let current = '';
    let own = 0;
    const listener = request => {
      const url = new URL(request.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return;
      if (url.host === host) own += 1;
      else fail(label(current), `request to another host: ${url.host}${url.pathname}`);
    };
    page.on('request', listener);
    try {
      for (current of paths) {
        own = 0;
        await page.goto(`${origin}${current}${current.includes('?') ? '&' : '?'}lng=en`);
        await page.waitForSelector('main h1');
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(1000);
        assert.ok(own > 0, `${label(current)}: no request was seen`);
        results.push({ path: label(current), ownRequests: own });
      }
    } finally { page.off('request', listener); }
  };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await walk(page, PUBLIC_VIEWS, false);
    const cookies = (await context.cookies()).map(cookie => cookie.name);
    if (cookies.length) fail('visitor', `cookies: ${cookies.join(', ')}`);
    const stored = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
    const unexpected = stored.filter(key => !['sdkdue-theme', 'i18nextLng'].includes(key));
    if (unexpected.length) fail('visitor', `browser storage: ${unexpected.join(', ')}`);
    results.push({ visitor: { cookies, stored } });
  } finally { await context.close(); }
  await walk(userPage, APP_VIEWS, true);
}

/**
 * The keyboard's place survives the hand-over. The app replaces the prerendered markup, so a control
 * focused before that is removed: the scripts are held, the keys pressed, and the focus read again in the app's own copy.
 * Signed in, the page is mounted a second time when the session answers: the focus survives that too.
 */
export async function focusThroughHandOver({ browser, origin, fail, results }) {
  const focused = page => page.evaluate(() => { const node = document.activeElement; return !node || node === document.body ? 'body' : [node.tagName, node.id.includes('main') ? node.id : '', node.getAttribute('href'), node.getAttribute('aria-label') ?? node.textContent.trim().slice(0, 40)].join(' '); });
  const place = page => page.evaluate(() => ({ scroll: Math.round(scrollY), open: [...document.querySelectorAll('header details')].some(menu => menu.open) }));
  const mark = page => page.evaluate(() => { document.querySelector('.pp-skip').dataset.qaOld = ''; });
  const replaced = page => page.waitForFunction(() => document.querySelector('.pp-skip') && !document.querySelector('[data-qa-old]'), null, { timeout: 60000 });
  const tab = async page => { await page.keyboard.press('Tab'); };
  const visit = async ({ width, path, name, act, expect, email }) => {
    const label = `${path}@${width} (hand-over, ${name})`;
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    let start, answer;
    const started = new Promise(resolve => { start = resolve; }), answered = new Promise(resolve => { answer = resolve; });
    try {
      if (email) await signIn(context, origin, email);
      await context.route(/\/assets\/[^?]+\.js/, async route => { await started; await route.continue().catch(() => {}); });
      if (email) await context.route('**/api/auth/get-session*', async route => { await answered; await route.continue().catch(() => {}); });
      const page = await context.newPage();
      await page.goto(`${origin}${path}?lng=en`, { waitUntil: 'commit' });
      await page.waitForSelector('footer a[href]', { state: 'attached' });
      // A face that arrives later changes the page's height, and with it the scroll position at the foot of the page.
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await act(page);
      const before = { focus: await focused(page), ...await place(page) };
      if (!expect.test(before.focus)) fail(label, `focus on ${before.focus} before the app starts`);
      const compare = async moment => {
        const after = { focus: await focused(page), ...await place(page) };
        results.push({ handOver: label, moment, before, after });
        if (JSON.stringify(after) !== JSON.stringify(before)) fail(label, `${moment}: ${JSON.stringify(before)} became ${JSON.stringify(after)}`);
      };
      await mark(page);
      start();
      await replaced(page);
      await compare('app started');
      if (!email) return;
      await mark(page);
      answer();
      await replaced(page);
      await compare('session known');
    } catch (error) { fail(label, error.message.split('\n')[0]); } finally { start(); answer(); await context.close(); }
  };
  const skip = { name: 'skip link', act: tab, expect: /^A {2}#main/ };
  const footer = { name: 'footer link', act: page => page.locator('footer a[href]').nth(2).focus(), expect: /^A/ };
  for (const width of [375, 1440]) {
    for (const path of PAGES) await visit({ width, path, ...skip });
    await visit({ width, path: '/requirements/wear-os', ...footer });
    await visit({ width, path: '/requirements/wear-os', name: 'signed in', email: 'other@example.test', act: footer.act, expect: footer.expect });
  }
  await visit({ width: 1440, path: '/requirements/wear-os', name: 'language menu', act: async page => { await page.locator('header summary').focus(); await page.keyboard.press('Enter'); await tab(page); }, expect: /^A/ });
}

export async function publicPages({ browser, origin, dir, userPage }) {
  // Reduced motion keeps entrance transforms from shrinking measured targets.
  const context = await browser.newContext({ viewport: { width: 375, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const findings = [];
  const results = [];
  const fail = (path, issue) => findings.push(`${path}: ${issue}`);
  try {
    await oneHostOnly({ browser, origin, userPage, fail, results });
    // After JavaScript: heads, language redirects and the lab budgets.
    await seoRuntime({ browser, origin, dir, fail, results });

    await focusThroughHandOver({ browser, origin, fail, results });

    const titles = new Map();
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await page.goto(`${origin}${path}?lng=en`);
        await page.waitForSelector('main#main');
        await page.waitForFunction(() => document.title && document.title !== 'SDKDue');
        const result = await inspect(page);
        await page.keyboard.press('Tab');
        result.firstFocus = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim() ?? '', href: document.activeElement?.getAttribute('href') }));
        results.push({ path, width, ...result });
        if (result.firstFocus.href !== '#main') fail(`${path}@${width}`, `first focusable is ${JSON.stringify(result.firstFocus)}, not the skip link`);
        if (result.h1 !== 1) fail(`${path}@${width}`, `${result.h1} h1 elements`);
        for (const target of result.undersized) fail(`${path}@${width}`, `target ${JSON.stringify(target)}`);
        if (width !== 375) continue;
        if (titles.has(result.title)) fail(path, `title duplicates ${titles.get(result.title)}`);
        titles.set(result.title, path);
        if (!result.description || result.description.length > 160) fail(path, `description ${JSON.stringify(result.description)}`);
        if (!result.canonical?.endsWith(path)) fail(path, `canonical ${result.canonical}`);
        if (!result.ogTitle || !result.twitterCard) fail(path, 'missing Open Graph/Twitter tags');
        if (JSON.stringify(result.hreflang) !== JSON.stringify([...LOCALES, 'x-default'].sort())) fail(path, `hreflang ${result.hreflang.join(',')}`);
      }
    }

    // The public pages above read the session as well. A pause closes the window of the session limit (helpers.mjs);
    // past it the dashboard shows "Unable to verify your session" instead of the page.
    await userPage.waitForTimeout(11_000);
    for (const path of ['/dashboard', '/dashboard/settings/channels', '/requirements']) {
      await userPage.goto(`${origin}${path}?lng=en`);
      await userPage.waitForSelector('main h1');
      const appResult = await inspect(userPage);
      await userPage.keyboard.press('Tab');
      const skip = await userPage.evaluate(() => document.activeElement?.getAttribute('href'));
      if (!['#main', '#app-main'].includes(skip)) fail(`${path} (signed in)`, `first focusable is ${skip}, not a skip link`);
      results.push({ path, signedIn: true, h1: appResult.h1, robots: appResult.robots });
      if (appResult.h1 !== 1) fail(`${path} (signed in)`, `${appResult.h1} h1 elements`);
      if (path.startsWith('/dashboard') && !/noindex/.test(appResult.robots ?? '')) fail(`${path} (signed in)`, `robots ${appResult.robots}`);
    }
  } finally {
    writeFileSync(`${dir}/public-pages.json`, JSON.stringify({ findings, results }, null, 2));
    await context.close();
  }
  console.log(`Public pages: ${results.length} visits, ${findings.length} findings`);
  assert.deepEqual(findings, [], 'public-page SEO, accessibility and privacy findings');
}
