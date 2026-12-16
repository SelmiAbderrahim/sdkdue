// Dashboard QA (`make qa-dashboard`): on the disposable `sdkdue-qa-dashboard` project with the mail double
// (tests/qa/doubles.ts), so no message leaves the host.
//
// Part `matrix`: an account without listings (`dash-empty`) and one with the demo portfolio (`dash-full`), every covered page, in en and ar, light and dark, at 1280 × 800 and 1094 × 807 (sidebar expanded and
// collapsed), 768 × 1024 and 375 × 812. Each view: no sideways page scroll; the launcher rules (it is there on every page
// but Help; the box does not move while scrolling, its label follows the width, no control, alert or text under the
// visible button at twelve scroll positions in the light theme and three in the dark one, not standing aside at the end
// of the page, the last control scrolls clear), on the CSV preview too; the whole sidebar visible at 800 px or its scroll marks set, nothing clipped; no internal configuration
// wording; in dark mode no white panel. Plus: a switch in a scrolled dialog body never covers its header or footer; the
// rules table inside its container on a desktop and as cards at 375 px; every feature open to
// the empty account: no lock, plan label or upgrade link on any page.
// Part `cls`: layout shift below 0.1 while Portfolio loads, empty and filled, at 1094 × 807 and 375 × 812.
// Part `actions`: every control the QA pass could not press (Resend email, Send sample, the support form,
// Download the template, Export the register, hiding the setup
// checklist, Delete account, Sign out, saving Reminders, creating a listing, a channel and a developer account,
// "Do it for me", CSV upload and drop), the import error focused and in view, and "Show me" from the checklist (pending
// at once, the card beside its target, its close answering a real press, the stop toast in the toast region).
// Parts `bugs` and `dialogs` (dashboard-bugs.mjs): checks of single screens, and a sweep
// of every dialog, sheet and picker at 375 × 667 and 1280 × 720.
// QA_DASHBOARD_PART: a comma list of matrix, cls, show-me, actions, audit, bugs and dialogs (default: all); an
// unknown name fails.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dashboardBugs, dashboardDialogs } from './dashboard-bugs.mjs';
import { fill, goTo, launcherProblems, pressAtCentre, settle, stepper, until, variantOf } from './dashboard-kit.mjs';
import { ORIGIN, authPost, words } from './helpers.mjs';
import { DOUBLES, mailTo, openAs } from './journey-kit.mjs';

const pathOf = (page) => new URL(page.url()).pathname;

/** Pages every account opens; the listing detail page is added for the account with listings. */
const PAGES = [
  '/dashboard',
  '/dashboard/import',
  '/dashboard/developer-accounts',
  '/dashboard/settings/reminders',
  '/dashboard/channels',
  '/dashboard/api-keys',
  '/dashboard/api-docs',
  '/dashboard/help',
  '/dashboard/help/rules',
];
/** The sizes of the matrix; `collapse` views are taken with the sidebar expanded and collapsed. */
const SIZES = [
  { width: 1280, height: 800, collapse: true },
  { width: 1094, height: 807, collapse: true },
  { width: 768, height: 1024 },
  { width: 375, height: 812 },
];
const LANGUAGES = ['en', 'ar'];
/** A new title for every listing of the demo portfolio (services/listings/demo-portfolio.ts): six rows that change. */
const PREVIEW_ROWS = [['harborfitness', 'Harbor Fitness', 'phone_tablet'], ['ledgernotes', 'Ledger Notes', 'phone_tablet'], ['cityparking', 'City Parking', 'phone_tablet'], ['grocerygo', 'Grocery Go', 'phone_tablet'], ['museumtv', 'Museum TV', 'android_tv'], ['fieldops', 'Field Ops', 'phone_tablet']];
const PREVIEW_CSV = ['package_name,title,form_factor', ...PREVIEW_ROWS.map(([name, title, formFactor]) => `com.example.${name},${title} for City Services,${formFactor}`), ''].join('\n');
const THEMES = ['light', 'dark'];
/** Wording that must not appear (internal configuration shown to people). */
const INTERNAL = /server log|SUPPORT_INBOX|RESEND_API_KEY|not configured on this server|this SDKDue instance|environment variable|\.env\b|mail service/i;

/** The checks of one view; returns the problems found. */
async function viewProblems(page, label, { theme }) {
  return page.evaluate(({ label, theme, internal }) => {
    const problems = [];
    const add = (message) => problems.push(`${label}: ${message}`);
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    if (overflow > 0) add(`horizontal page scroll (${overflow}px)`);
    const text = document.body.innerText;
    const leaked = new RegExp(internal, 'i').exec(text);
    if (leaked) add(`internal wording "${leaked[0]}" on the page`);
    // The sidebar at a desktop width: every link in view, or the scroll marks say there is more; nothing clipped.
    const aside = document.querySelector('aside.app-sidebar');
    if (aside && getComputedStyle(aside).display !== 'none') {
      const box = aside.getBoundingClientRect();
      const scroll = aside.querySelector('[data-sidebar-scroll]');
      const view = scroll?.getBoundingClientRect();
      const links = [...aside.querySelectorAll('[data-sidebar-scroll] a, [data-sidebar-scroll] button')];
      const hidden = links.filter((link) => { const r = link.getBoundingClientRect(); return r.top < view.top - 1 || r.bottom > view.bottom + 1; });
      if (hidden.length && !(scroll.hasAttribute('data-more-above') || scroll.hasAttribute('data-more-below'))) add(`${hidden.length} sidebar link(s) out of view without a scroll mark`);
      for (const link of links) {
        const r = link.getBoundingClientRect();
        if (r.height && r.height < 43.5) add(`sidebar link "${link.textContent.trim().slice(0, 20)}" is ${Math.round(r.height)} px high`);
        if (r.right > box.right + 1 || r.left < box.left - 1) add(`sidebar link "${link.textContent.trim().slice(0, 20)}" clipped sideways`);
      }
      const footer = aside.querySelector('[data-sidebar-footer]')?.getBoundingClientRect();
      if (footer && (footer.bottom > box.bottom + 1 || footer.top < box.top)) add('the sidebar footer is clipped');
    }
    // Dark mode: no white panel in the page.
    if (theme === 'dark') {
      if (!document.documentElement.classList.contains('dark')) add('dark theme not applied');
      for (const element of document.querySelectorAll('#app-main *')) {
        const r = element.getBoundingClientRect();
        if (r.width * r.height < 400) continue;
        const background = getComputedStyle(element).backgroundColor;
        if (background === 'rgb(255, 255, 255)') { add(`white panel in dark mode: ${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`); break; }
      }
    }
    return problems;
  }, { label, theme, internal: INTERNAL.source });
}

/** Item 2: in the Preferences dialog, scrolled step by step, nothing of the body is drawn over its header or footer. */
async function dialogStackingProblems(page, locale, label) {
  const common = words('common', locale);
  const problems = [];
  const drawer = page.getByRole('button', { name: common.nav.openMenu, exact: true });
  if (await drawer.isVisible()) {
    await drawer.click();
    await page.getByRole('dialog').locator('[data-account-menu-trigger]').click();
  } else {
    await page.locator('aside [data-account-menu-trigger]').click();
  }
  await page.getByRole('menuitem', { name: common.nav.preferences, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: common.nav.preferences, exact: true });
  await dialog.waitFor();
  await settle(page, 400);
  const found = await dialog.evaluate(async (root) => {
    const out = [];
    const header = root.querySelector('[data-overlay-title]')?.closest('div');
    const footer = [...root.querySelectorAll('div')].find((element) => getComputedStyle(element).position === 'sticky' && element.querySelector('button[type="submit"]'));
    const body = [...root.querySelectorAll('*')].find((element) => element.scrollHeight > element.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(element).overflowY)) ?? root;
    for (let step = 0; step <= 12; step += 1) {
      body.scrollTop = (body.scrollHeight - body.clientHeight) * (step / 12);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      for (const [name, part] of [['header', header], ['footer', footer]]) {
        if (!part) continue;
        const r = part.getBoundingClientRect();
        for (const fx of [0.1, 0.5, 0.9]) {
          const hit = document.elementFromPoint(r.left + fx * r.width, r.top + r.height / 2);
          // The window's own close control stands in the header's reserved end padding, above it by design.
          if (!hit || part.contains(hit) || hit.closest('[data-overlay-close]')) continue;
          const control = hit.closest('button, [role], a, input, label') ?? hit;
          const attributes = [...control.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'role' || a.name === 'id').map((a) => `[${a.name}${a.value ? `=${a.value.slice(0, 24)}` : ''}]`).join('');
          out.push(`${name} covered by ${control.tagName.toLowerCase()}${attributes} "${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 30)}" at step ${step}`);
        }
      }
    }
    return [...new Set(out)];
  });
  for (const message of found) problems.push(`${label}: Preferences ${message}`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  return problems;
}

/** Item 4: the rules table fits its container on a desktop; cards at 375 px. */
async function rulesProblems(page, label, width) {
  return page.evaluate(({ label, width }) => {
    const table = document.querySelector('[data-rules-table]');
    const cards = document.querySelector('[data-rules-cards]');
    const shown = (element) => element && getComputedStyle(element).display !== 'none' && element.getBoundingClientRect().width > 0;
    const problems = [];
    if (width >= 1024) {
      if (!shown(table)) problems.push(`${label}: the rules table is not shown`);
      else {
        const box = table.closest('[data-rules-table]') ?? table;
        const inner = box.querySelector('table') ?? box;
        if (inner.scrollWidth > box.clientWidth + 1) problems.push(`${label}: the rules table is wider than its container (${inner.scrollWidth} > ${box.clientWidth})`);
      }
    }
    if (width < 768) {
      if (!shown(cards)) problems.push(`${label}: the rules are not cards at ${width} px`);
      if (shown(table)) problems.push(`${label}: the rules table is shown at ${width} px`);
    }
    return problems;
  }, { label, width });
}

/** Every feature is open to every account: no lock, no plan label, no upgrade notice or link; the checklist says why a step waits. */
async function openProblems(page, path, label) {
  const problems = [];
  const check = (ok, message) => { if (!ok) problems.push(`${label}: ${message}`); };
  const found = await page.evaluate(() => ({
    locks: document.querySelectorAll('#app-main svg.lucide-lock, [data-locked], [data-owner-email-setting="locked"], [data-recipients-locked]').length,
    prompts: document.querySelectorAll('[data-upgrade-prompt], [data-upgrade-card], a[href*="/dashboard/billing"], a[href*="/pricing"]').length,
    plan: document.querySelectorAll('[data-plan-badge], [data-account-menu-plan]').length,
  }));
  check(found.locks === 0, `${found.locks} lock(s)`);
  check(found.prompts === 0, `${found.prompts} upgrade notice(s) or link(s)`);
  check(found.plan === 0, 'a plan label');
  if (path === '/dashboard/settings/reminders') check(await page.locator('#reminders-owner-email').isEnabled(), 'the owner-email switch cannot be used');
  if (path === '/dashboard') {
    const blocked = page.locator('[data-setup-checklist] [data-export-blocked]');
    check(await blocked.count() === 1 && (await blocked.innerText()).trim().length > 0, 'the checklist export step has no stated reason');
  }
  return problems;
}

/** One signed-in context per account, language and theme; every page in every size. */
async function matrix({ browser, errors, dir, problems }) {
  const accounts = [
    { email: 'dash-empty@example.test', empty: true },
    { email: 'dash-full@example.test', empty: false },
  ];
  let views = 0;
  // A page that does not load (goTo names it) is one problem; the views after it are still taken.
  const attempt = async (name, run) => { try { await run(); } catch (error) { problems.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`); } };
  for (const account of accounts) {
    for (const locale of LANGUAGES) {
      for (const theme of THEMES) {
        const first = SIZES[0];
        const session = await openAs(browser, variantOf(locale, theme, first), { email: account.email, errors });
        const { page } = session;
        try {
          const pages = [...PAGES];
          if (!account.empty) {
            await goTo(page, locale, '/dashboard');
            const href = await page.locator('[data-guide="portfolio.row-link"]').first().getAttribute('href');
            if (href) pages.push(href.split('?')[0]);
          }
          for (const path of pages) await attempt(`${account.email.split('@')[0]} ${locale} ${theme} ${path}`, async () => {
            await page.setViewportSize({ width: first.width, height: first.height });
            await goTo(page, locale, path);
            for (const size of SIZES) {
              await page.setViewportSize({ width: size.width, height: size.height });
              for (const collapsed of size.collapse ? [false, true] : [false]) {
                const toggle = page.locator('[data-sidebar-toggle]');
                if (size.collapse && (await toggle.getAttribute('aria-expanded')) === String(collapsed)) await toggle.click();
                await settle(page, 300);
                const label = `${account.email.split('@')[0]} ${locale} ${theme} ${size.width}×${size.height}${size.collapse ? (collapsed ? ' collapsed' : ' expanded') : ''} ${path}`;
                problems.push(...(await viewProblems(page, label, { theme })));
                problems.push(...(await launcherProblems(page, label, path, { dense: theme === 'light' })));
                if (path === '/dashboard/help/rules') problems.push(...(await rulesProblems(page, label, size.width)));
                views += 1;
              }
              if (size.collapse && (await page.locator('[data-sidebar-toggle]').getAttribute('aria-expanded')) === 'false') await page.locator('[data-sidebar-toggle]').click();
            }
            if (account.empty && theme === 'light') {
              await page.setViewportSize({ width: first.width, height: first.height });
              problems.push(...(await openProblems(page, path, `${account.email.split('@')[0]} ${locale} ${path}`)));
            }
          });
          // The CSV preview, a page full of text the empty import page does not have. It writes nothing.
          if (!account.empty && theme === 'light') await attempt(`${account.email.split('@')[0]} ${locale} CSV preview`, async () => {
            await page.setViewportSize({ width: first.width, height: first.height });
            await goTo(page, locale, '/dashboard/import');
            await page.locator('[data-guide="import.csv"] textarea').fill(PREVIEW_CSV);
            await page.locator('[data-guide="import.preview"]').click();
            await page.locator('[data-import-preview]').waitFor();
            assert.equal(await page.locator('[data-import-preview] [data-row-action="update"]').count(), PREVIEW_ROWS.length, 'the CSV preview shows a change for every listing');
            for (const size of SIZES) {
              await page.setViewportSize({ width: size.width, height: size.height });
              await settle(page, 300);
              const label = `${account.email.split('@')[0]} ${locale} ${theme} ${size.width}×${size.height} CSV preview`;
              problems.push(...(await viewProblems(page, label, { theme })));
              problems.push(...(await launcherProblems(page, label, '/dashboard/import', { dense: true })));
              views += 1;
            }
          });
          // Item 2: a switch in the scrolled Preferences body, at a phone and a desktop size.
          for (const size of [SIZES[3], SIZES[0]]) {
            await page.setViewportSize({ width: size.width, height: size.height });
            await goTo(page, locale, '/dashboard/channels');
            problems.push(...(await dialogStackingProblems(page, locale, `${account.email.split('@')[0]} ${locale} ${theme} ${size.width}`)));
          }
          mkdirSync(`${dir}/dashboard`, { recursive: true });
          await page.setViewportSize({ width: 375, height: 812 });
          await goTo(page, locale, '/dashboard');
          await page.screenshot({ path: `${dir}/dashboard/${account.empty ? 'empty' : 'full'}-${locale}-${theme}-375.jpg`, type: 'jpeg', quality: 55 });
        } finally {
          await session.close();
        }
      }
    }
  }
  return views;
}

/** Item 6: the layout shift while Portfolio loads, from a fresh context. */
async function layoutShift({ browser, errors, problems, results }) {
  for (const email of ['dash-empty@example.test', 'dash-full@example.test']) {
    for (const size of [{ width: 1094, height: 807 }, { width: 375, height: 812 }]) {
      const session = await openAs(browser, variantOf('en', 'light', size), { email, errors });
      try {
        await session.context.addInitScript(() => {
          window.__cls = 0;
          window.__clsSources = [];
          const name = (node) => (node instanceof Element ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${[...node.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).slice(0, 3).join('')}.${String(node.className).split(' ').slice(0, 3).join('.')}` : String(node?.nodeName));
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              window.__cls += entry.value;
              for (const source of entry.sources ?? []) window.__clsSources.push(`${entry.value.toFixed(3)} @${Math.round(entry.startTime)}ms ${name(source.node)}${source.node?.isConnected === false ? ' (removed)' : ''} "${(source.node?.textContent ?? '').trim().slice(0, 40)}" ${Math.round(source.previousRect.y)}→${Math.round(source.currentRect.y)} h${Math.round(source.previousRect.height)}→${Math.round(source.currentRect.height)}`);
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        await session.page.goto(`${ORIGIN}/dashboard`);
        await session.page.locator('#app-main h1').first().waitFor();
        await session.page.waitForLoadState('networkidle').catch(() => {});
        await session.page.waitForTimeout(1500);
        const { cls, sources } = await session.page.evaluate(() => ({ cls: window.__cls, sources: window.__clsSources.slice(0, 8) }));
        results.push({ email, ...size, cls: Number(cls.toFixed(4)), sources });
        if (cls >= 0.1) problems.push(`${email} ${size.width}×${size.height}: layout shift ${cls.toFixed(3)} while Portfolio loads (≥ 0.1): ${sources.join(' | ')}`);
      } finally {
        await session.close();
      }
    }
  }
}

/** Item 10: "Show me" from the checklist on an empty portfolio, the card beside its target, its close, the toast. */
async function showMe({ browser, errors, problems }) {
  const guide = words('guide');
  for (const size of [{ width: 1094, height: 807 }, { width: 375, height: 812 }]) {
    const label = `Show me at ${size.width}×${size.height}`;
    const session = await openAs(browser, variantOf('en', 'light', size), { email: `dash-guide-${size.width}@example.test`, errors });
    const { page } = session;
    try {
      await goTo(page, 'en', '/dashboard');
      const button = page.locator('[data-step="listing"] [data-guide-show-me]');
      await button.waitFor();
      await button.click();
      // Pending at once, until the card stands.
      const busy = await button.getAttribute('aria-busy').catch(() => null);
      const card = page.locator('[data-guide-card]');
      await card.waitFor({ timeout: 15_000 });
      if (busy !== 'true' && !(await card.isVisible())) problems.push(`${label}: "Show me" shows no pending state`);
      await settle(page, 800);
      const place = await page.evaluate(() => {
        const card = document.querySelector('[data-guide-card]').getBoundingClientRect();
        const ring = document.querySelector('[data-guide-ring]')?.getBoundingClientRect();
        const mode = document.querySelector('[data-guide-card]').getAttribute('data-mode');
        if (!ring) return { mode, ring: false };
        const dx = Math.max(0, ring.left - card.right, card.left - ring.right);
        const dy = Math.max(0, ring.top - card.bottom, card.top - ring.bottom);
        const overlap = dx === 0 && dy === 0;
        const inView = card.left >= -1 && card.top >= -1 && card.right <= innerWidth + 1 && card.bottom <= innerHeight + 1;
        return { mode, ring: true, gap: Math.max(dx, dy), overlap, inView, card: [card.left, card.top, card.width, card.height].map(Math.round), lit: [ring.left, ring.top, ring.width, ring.height].map(Math.round) };
      });
      if (!place.ring) problems.push(`${label}: no target lit for the first step`);
      else {
        if (place.overlap) problems.push(`${label}: the card ${place.card} covers its target ${place.lit}`);
        if (!place.inView) problems.push(`${label}: the card ${place.card} leaves the viewport`);
        if (place.mode === 'floating' && place.gap > 64) problems.push(`${label}: the card ${place.card} stands ${Math.round(place.gap)} px from its target ${place.lit} (not beside it)`);
      }
      // The close "×" answers a real press at its centre and is at least 44 × 44.
      const stop = card.locator('[data-guide-stop]');
      const point = await pressAtCentre(page, stop, `${label}: the card's close`).catch((error) => { problems.push(String(error.message)); return null; });
      if (point && (point.width < 44 || point.height < 44)) problems.push(`${label}: the card's close is ${Math.round(point.width)} × ${Math.round(point.height)} px`);
      await card.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => problems.push(`${label}: the card stays after its close was pressed`));
      // The stop toast stands in the toast region, its close inside its own box, clear of the launcher.
      const toast = page.locator('[data-sonner-toast]').filter({ hasText: fill(guide.live.stoppedToast, { title: '' }).trim().slice(0, 10) });
      if (await toast.first().waitFor({ timeout: 5_000 }).then(() => true, () => false)) {
        const found = await toast.first().evaluate((element) => {
          const out = [];
          const box = element.getBoundingClientRect();
          if (!element.closest('[data-toast-host], [data-sonner-toaster]')) out.push('outside the toast region');
          const close = element.querySelector('[data-close-button]')?.getBoundingClientRect();
          if (close && (close.left < box.left - 1 || close.right > box.right + 1 || close.top < box.top - 1 || close.bottom > box.bottom + 1)) out.push('its close button sticks out of its box');
          const launcher = document.querySelector('[data-guide-launcher]')?.getBoundingClientRect();
          if (launcher && launcher.width && box.left < launcher.right && launcher.left < box.right && box.top < launcher.bottom && launcher.top < box.bottom) out.push('it covers the launcher');
          return out;
        });
        for (const message of found) problems.push(`${label}: the stop toast ${message}`);
      } else problems.push(`${label}: no "Guide stopped" toast`);
    } finally {
      await session.close();
    }
  }
}

/** The controls the QA pass could not press, each on its own account. */
async function actions({ browser, errors, dir, problems, log }) {
  const step = stepper(problems, log);
  const en = (ns) => words(ns, 'en');
  const desktop = { width: 1280, height: 800 };

  // Empty: "Do it for me", the import error, a first listing, the checklist.
  {
    const session = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-act-empty@example.test', errors });
    const { page } = session;
    try {
      await step('Do it for me (add-your-first-listing)', async () => {
        await goTo(page, 'en', '/dashboard?guide=add-your-first-listing');
        const card = page.locator('[data-guide-card]');
        await card.waitFor({ timeout: 15_000 });
        await pressAtCentre(page, card.locator('[data-guide-do]'), 'Do it for me');
        await page.locator('[data-guide="listing-form.package"]').first().waitFor({ timeout: 10_000 });
        await pressAtCentre(page, page.locator('[data-guide-card] [data-guide-stop]'), 'stop the guide');
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').first().waitFor({ state: 'hidden', timeout: 5_000 }).catch(async () => {
          const discard = page.getByRole('alertdialog').getByRole('button', { name: en('common').actions.discard, exact: true });
          if (await discard.isVisible()) await discard.click();
        });
      });
      await step('Import error focused and in view', async () => {
        await goTo(page, 'en', '/dashboard/import');
        await page.locator('[data-guide="import.csv"] textarea').fill('package_name,title,foo,bar\ncom.example.qa,QA app,1,2\n');
        await page.locator('[data-guide="import.preview"]').click();
        const heading = page.getByText(en('imports').preview.errorTitle, { exact: true });
        await heading.waitFor();
        await until(() => heading.evaluate((element) => document.activeElement === element), 'the error heading takes focus', 5_000);
        const inView = await heading.evaluate((element) => { const r = element.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
        assert.ok(inView, 'the error heading is in view');
        const text = await page.locator('[role="alert"]').filter({ has: heading }).innerText();
        assert.ok(text.includes('foo') && text.includes('bar'), 'both unknown columns are named');
      });
      await step('Create a listing', async () => {
        await goTo(page, 'en', '/dashboard');
        await page.locator('[data-guide="portfolio.add"]').filter({ visible: true }).first().click();
        await page.locator('[data-guide="listing-form.package"] input').first().fill('com.example.dashqa');
        await page.locator('[data-guide="listing-form.title"] input').first().fill('Dashboard QA app');
        await page.locator('[data-guide="listing-form.submit"]').click();
        await page.getByRole('dialog').first().waitFor({ state: 'hidden', timeout: 15_000 });
        await page.getByText('Dashboard QA app').first().waitFor();
      });
      await step('Hide the setup checklist', async () => {
        await goTo(page, 'en', '/dashboard');
        await page.getByRole('button', { name: en('portfolio').setup.dismiss, exact: true }).click();
        await page.locator('[data-setup-checklist="open"]').waitFor({ state: 'hidden' });
        await goTo(page, 'en', '/dashboard');
        assert.equal(await page.locator('[data-setup-checklist="open"]').count(), 0, 'the checklist stays hidden after a reload');
      });
    } finally {
      await session.close();
    }
  }

  // With listings: sample, support, template, upload, drop, export, reminders, channel, developer account.
  {
    const session = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-act-full@example.test', errors });
    const { page } = session;
    const settings = en('settings');
    try {
      await step('Send sample', async () => {
        const before = (await mailTo('dash-act-full@example.test')).length;
        await goTo(page, 'en', '/dashboard/settings/reminders');
        await page.locator('[data-sample-reminder]').getByRole('button', { name: settings.reminders.sample.action, exact: true }).click();
        await page.getByText(settings.reminders.sample.sent).first().waitFor();
        await until(async () => (await mailTo('dash-act-full@example.test')).length > before, 'the sample reaches the mail double');
      });
      await step('Save Reminders', async () => {
        await goTo(page, 'en', '/dashboard/settings/reminders');
        const stages = page.locator('[data-guide="reminders.stages"] [data-stage]');
        const count = await stages.count();
        await page.locator('[data-guide="reminders.stages"] [data-stage] button').first().click();
        await page.locator('[data-reminder-save-bar]').waitFor();
        await page.locator('[data-guide="reminders.save"]').click();
        await page.getByText(settings.reminders.saved).first().waitFor();
        await goTo(page, 'en', '/dashboard/settings/reminders');
        assert.equal(await page.locator('[data-guide="reminders.stages"] [data-stage]').count(), count - 1, 'the saved plan has one stage less');
      });
      await step('Contact support', async () => {
        const common = en('common');
        const before = (await mailTo('support@example.test')).length;
        await goTo(page, 'en', '/dashboard/help');
        await page.locator('section[aria-labelledby="help-support-heading"] button').click();
        const dialog = page.getByRole('dialog', { name: common.support.dialogTitle });
        await dialog.locator('#support-message').fill('QA support request from the disposable stack.');
        await dialog.getByRole('button', { name: common.support.send, exact: true }).click();
        await page.getByText(common.support.toastDelivered).first().waitFor();
        await until(async () => (await mailTo('support@example.test')).length > before, 'the request reaches the support address');
      });
      // A role that earlier versions gave to operators opens nothing: the pages of an ordinary account, no address beyond.
      await step('An old operator role is an ordinary account', async () => {
        const old = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-old-role@example.test', errors });
        try {
          await goTo(old.page, 'en', '/dashboard');
          const paths = await old.page.locator('aside a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')));
          await goTo(page, 'en', '/dashboard');
          const ordinary = await page.locator('aside a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')));
          assert.deepEqual(paths, ordinary, 'the sidebar of an ordinary account');
          const answer = await old.context.request.get(`${ORIGIN}/api/trpc/admin.users`);
          assert.equal(answer.status(), 404, 'no operator procedure answers');
        } finally { await old.close(); }
      });
      await step('Download the template', async () => {
        await goTo(page, 'en', '/dashboard/import');
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: en('imports').template.download, exact: true }).click()]);
        const chunks = [];
        for await (const chunk of await file.createReadStream()) chunks.push(chunk);
        const text = Buffer.concat(chunks).toString('utf8');
        assert.ok(text.startsWith('\uFEFF') && text.includes('package_name'), 'the template has its BOM and header');
      });
      const csv = 'package_name,title,form_factor,target_sdk\ncom.example.dashupload,Upload app,phone_tablet,35\n';
      await step('CSV file upload', async () => {
        await goTo(page, 'en', '/dashboard/import');
        await page.locator('#import-file-input').setInputFiles({ name: 'upload.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
        await page.locator('[data-file-name]').waitFor();
        await page.locator('[data-guide="import.preview"]').click();
        await page.locator('[data-import-preview]').waitFor({ timeout: 20_000 });
      });
      await step('CSV drag and drop', async () => {
        await goTo(page, 'en', '/dashboard/import');
        const transfer = await page.evaluateHandle((text) => {
          const data = new DataTransfer();
          data.items.add(new File([text], 'dropped.csv', { type: 'text/csv' }));
          return data;
        }, csv);
        const zone = page.locator('[data-file-dropzone]');
        await zone.dispatchEvent('dragenter', { dataTransfer: transfer });
        await zone.dispatchEvent('dragover', { dataTransfer: transfer });
        await zone.dispatchEvent('drop', { dataTransfer: transfer });
        await page.locator('[data-file-name]').filter({ hasText: 'dropped.csv' }).waitFor();
        await page.locator('[data-guide="import.preview"]').click();
        await page.locator('[data-import-preview]').waitFor({ timeout: 20_000 });
      });
      for (const format of ['csv', 'pdf']) {
        await step(`Export the register (${format})`, async () => {
          await goTo(page, 'en', '/dashboard');
          await page.locator('[data-guide="portfolio.export"]').filter({ visible: true }).first().click();
          const dialog = page.getByRole('dialog', { name: en('portfolio').register.title, exact: true });
          await dialog.waitFor();
          await dialog.locator(`input[name="register-format"][value="${format}"]`).check();
          const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), dialog.locator('[data-guide="register.submit"]').click()]);
          assert.ok(file.suggestedFilename().endsWith(`.${format}`), `a .${format} file`);
          await dialog.waitFor({ state: 'hidden' }).catch(() => page.keyboard.press('Escape'));
        });
      }
      await step('Create a channel', async () => {
        await goTo(page, 'en', '/dashboard/channels');
        await page.locator('[data-guide="channels.add"]').click();
        await page.locator('#channel-name').fill('Dashboard QA mail');
        // An email channel sends to its extra recipients (the confirmation mail goes to the mail double).
        await page.locator('#channel-recipients').fill('release-team@example.com');
        await page.locator('[data-guide="channel-form.submit"]').click();
        await page.getByRole('dialog').first().waitFor({ state: 'hidden', timeout: 15_000 });
        await page.getByText('Dashboard QA mail').first().waitFor();
      });
      await step('Create a developer account', async () => {
        await goTo(page, 'en', '/dashboard/developer-accounts');
        await page.getByRole('button', { name: settings.developerAccounts.add, exact: true }).first().click();
        await page.locator('#developer-account-label').fill('Dashboard QA studio');
        await page.locator('button[type="submit"][form="developer-account-form"]').click();
        await page.getByRole('dialog').first().waitFor({ state: 'hidden', timeout: 15_000 });
        await page.getByText('Dashboard QA studio').first().waitFor();
      });
    } finally {
      await session.close();
    }
  }

  // Resend email: an account whose address is not confirmed, with verification required.
  await step('Resend email', async () => {
    const session = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-unverified@example.test', errors });
    try {
      const before = (await mailTo('dash-unverified@example.test')).length;
      await goTo(session.page, 'en', '/dashboard');
      await session.page.locator('[data-verify-banner="shown"] [data-verify-resend]').click();
      await until(async () => (await mailTo('dash-unverified@example.test')).length > before, 'the verification mail reaches the mail double');
      assert.ok(await session.page.locator('[data-verify-resend]').isDisabled(), 'Resend waits for its cooldown');
    } finally {
      await session.close();
    }
  });

  // Sign out: the session ends and the dashboard sends to sign-in.
  await step('Sign out', async () => {
    const session = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-signout@example.test', errors });
    try {
      const { page } = session;
      await goTo(page, 'en', '/dashboard');
      await page.locator('aside [data-account-menu-trigger]').click();
      await page.locator('[data-account-sign-out]').click();
      await page.waitForURL((url) => url.pathname === '/login');
      await page.goto(`${ORIGIN}/dashboard`);
      await page.waitForURL((url) => url.pathname === '/login');
    } finally {
      await session.close();
    }
  });

  // Delete account: Preferences → Danger zone; afterwards the password signs in no more.
  await step('Delete account', async () => {
    const common = en('common');
    const session = await openAs(browser, variantOf('en', 'light', desktop), { email: 'dash-delete@example.test', errors });
    try {
      const { page } = session;
      await goTo(page, 'en', '/dashboard');
      await page.locator('aside [data-account-menu-trigger]').click();
      await page.getByRole('menuitem', { name: common.nav.preferences, exact: true }).click();
      const preferences = page.getByRole('dialog', { name: common.nav.preferences, exact: true });
      await preferences.locator('section[aria-labelledby="preferences-danger"]').getByRole('button', { name: common.preferences.deleteAccount.open, exact: true }).click();
      const confirm = page.getByRole('dialog', { name: common.preferences.deleteAccount.title, exact: true });
      await confirm.locator('#delete-account-password').fill(process.env.QA_PASSWORD);
      await confirm.getByRole('button', { name: common.preferences.deleteAccount.confirm, exact: true }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/dashboard'), { timeout: 20_000 });
      const again = await authPost(session.context, 'sign-in/email', { email: 'dash-delete@example.test', password: process.env.QA_PASSWORD });
      assert.equal(again.status(), 401, 'the deleted account signs in no more');
    } finally {
      await session.close();
    }
  });
  writeFileSync(`${dir}/dashboard/actions.txt`, `${log.join('\n')}\n`);
}

/** The window sizes of part `audit`. */
const AUDIT_SIZES = [{ width: 1094, height: 807 }, { width: 390, height: 844 }];

/** Boxes overlap (by more than a pixel). */
const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

/** A card stands at least 8 px inside the viewport on every side. */
async function cardInsideProblems(page, label) {
  const card = page.locator('[data-guide-card]');
  if (!(await card.count())) return [];
  const box = await card.first().evaluate((element) => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: innerWidth - r.right, bottom: innerHeight - r.bottom }; });
  return Object.entries(box).filter(([, gap]) => gap < 7.5).map(([side, gap]) => `${label}: the guide card is ${Math.round(gap)} px from the ${side} edge`);
}

/**
 * Part `audit`: browser checks at 1094 × 807 and 390 × 844, light and dark, en and
 * ar, with real presses where placement or scrolling is the point.
 */
async function audit({ browser, errors, problems, log }) {
  const step = stepper(problems, log);
  for (const locale of LANGUAGES) {
    const common = words('common', locale);
    const portfolio = words('portfolio', locale);
    const listing = words('listing', locale);
    for (const theme of THEMES) {
      const email = `dash-audit-${locale}-${theme}@example.test`;
      for (const size of AUDIT_SIZES) {
        const tag = `audit ${locale} ${theme} ${size.width}×${size.height}`;
        const desktop = size.width >= 1024;
        const session = await openAs(browser, variantOf(locale, theme, size), { email, errors });
        const { page } = session;
        try {
          // The product groups, Developers between Settings and Account, in the sidebar or the drawer.
          await step(`${tag}: navigation groups`, async () => {
            await goTo(page, locale, '/dashboard');
            let root = page.locator('aside.app-sidebar');
            if (!desktop) {
              await pressAtCentre(page, page.getByRole('button', { name: common.nav.openMenu, exact: true }), 'open the drawer');
              root = page.getByRole('dialog', { name: common.nav.navigation, exact: true });
              await root.waitFor();
            }
            const headings = await root.locator('[data-sidebar-heading]').allInnerTexts();
            assert.deepEqual(headings.map((text) => text.trim()), [common.nav.workspaceGroup, common.nav.settingsGroup, common.nav.developersGroup, common.nav.accountGroup]);
            const developers = await root.locator('[data-sidebar-heading]').nth(2).evaluate((heading) => [...heading.parentElement.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')));
            assert.deepEqual(developers, ['/dashboard/api-keys', '/dashboard/api-docs']);
            if (!desktop) { await page.keyboard.press('Escape'); await root.waitFor({ state: 'hidden' }); }
          });
          // At 1094 px (sidebar expanded and collapsed) the list fits its container, Status second and in view,
          // and the header actions stand beside the title.
          if (desktop) {
            for (const collapsed of [false, true]) {
              await step(`${tag}${collapsed ? ' collapsed' : ''}: Portfolio list fits`, async () => {
                await goTo(page, locale, '/dashboard');
                const toggle = page.locator('[data-sidebar-toggle]');
                if ((await toggle.getAttribute('aria-expanded')) === String(collapsed)) await pressAtCentre(page, toggle, 'sidebar toggle');
                await settle(page, 300);
                const found = await page.evaluate(() => {
                  const list = document.querySelector('[data-list-layout]');
                  const layout = list?.getAttribute('data-list-layout');
                  const sideways = list ? list.scrollWidth - list.clientWidth : -1;
                  const page = document.documentElement.scrollWidth - innerWidth;
                  const status = document.querySelector('[data-guide="portfolio.row-status"]');
                  const link = document.querySelector('[data-guide="portfolio.row-link"]');
                  let order = null;
                  if (layout !== 'cards' && status?.tagName === 'TD') {
                    const cells = [...status.parentElement.children];
                    order = cells.indexOf(status) - cells.findIndex((cell) => cell.contains(link));
                  }
                  const r = status?.getBoundingClientRect();
                  const inView = Boolean(r && r.left >= 0 && r.right <= innerWidth);
                  const title = document.querySelector('#app-main h1')?.getBoundingClientRect();
                  const actions = document.querySelector('[data-header-actions]')?.getBoundingClientRect();
                  const beside = !actions || !title || actions.top < title.bottom;
                  return { layout, sideways, page, order, inView, beside };
                });
                assert.ok(found.layout === 'table' || found.layout === 'folded', `layout is ${found.layout} at 1094 px`);
                assert.ok(found.sideways <= 1 && found.page <= 0, `sideways scroll (list ${found.sideways}px, page ${found.page}px)`);
                assert.equal(found.order, 1, 'Status is the column right after Listing');
                assert.ok(found.inView, 'Status is in view without scrolling');
                assert.ok(found.beside, 'the header actions wrap under the title');
                if (collapsed) await pressAtCentre(page, page.locator('[data-sidebar-toggle]'), 'sidebar toggle');
              });
            }
          }
          // Search-only navigation keeps the scroll position (search, a status chip, sort direction, Archived).
          await step(`${tag}: view changes keep the scroll`, async () => {
            await goTo(page, locale, '/dashboard');
            // Room below the list so the page can stand scrolled whatever the filter leaves.
            await page.evaluate(() => { document.querySelector('#app-main').style.paddingBottom = '1600px'; });
            // The control the person used stays where it stood: the page neither returns to the top nor jumps. Where
            // content above the control changes height (the results line, chips that wrap at 390 px) the browser's scroll
            // anchoring moves scrollY so the control does not move; that is the kept position, so the control's place on
            // screen is what is compared, and the page must not be back at the top.
            const kept = async (what, control, act) => {
              await control.evaluate((element) => element.scrollIntoView({ block: 'center' }));
              await settle(page);
              const before = await control.evaluate((element) => ({ top: Math.round(element.getBoundingClientRect().top), y: Math.round(window.scrollY) }));
              assert.ok(before.y > 0, `${what}: the page could not be scrolled before the change`);
              const url = page.url();
              await act();
              await page.waitForFunction((previous) => location.href !== previous, url, { timeout: 5_000 }).catch(() => {});
              await settle(page, 300);
              const after = await control.evaluate((element) => ({ top: Math.round(element.getBoundingClientRect().top), y: Math.round(window.scrollY) }));
              assert.ok(after.y > 0, `${what} took the page back to the top`);
              assert.ok(Math.abs(after.top - before.top) <= 2, `${what} moved its control on screen from ${before.top} to ${after.top} (scroll ${before.y} → ${after.y})`);
            };
            const search = page.locator('[data-guide="portfolio.filters"] input[type="search"]').first();
            await kept('typing a search', search, async () => { await search.fill('a'); });
            await kept('clearing the search', search, async () => { await search.fill(''); });
            const chip = page.locator('[data-summary]').first();
            await kept('a status chip', chip, () => pressAtCentre(page, chip, 'status chip'));
            await kept('the status chip again', chip, () => pressAtCentre(page, chip, 'status chip'));
            const direction = page.locator('#portfolio-sort').locator('xpath=following-sibling::button[1]');
            await kept('the sort direction', direction, () => pressAtCentre(page, direction, 'sort direction'));
            await kept('the sort direction back', direction, () => pressAtCentre(page, direction, 'sort direction'));
          });
          // With a selection the launcher hides and the last row or card scrolls clear of the toolbar.
          await step(`${tag}: bulk toolbar clearance`, async () => {
            await goTo(page, locale, '/dashboard');
            await pressAtCentre(page, page.getByRole('checkbox', { name: portfolio.table.selectAll, exact: true }).first(), 'select all');
            const toolbar = page.getByRole('toolbar', { name: portfolio.bulk.toolbar, exact: true });
            await toolbar.waitFor();
            await settle(page, 400);
            assert.ok(!(await page.locator('[data-guide-launcher]').isVisible().catch(() => false)), 'the launcher shows while a selection exists');
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await settle(page, 300);
            const clear = await page.evaluate(() => {
              const bar = document.querySelector('[role="toolbar"]').getBoundingClientRect();
              const rows = [...document.querySelectorAll('[data-listing]')].filter((row) => row.getBoundingClientRect().height > 0);
              const last = rows.at(-1)?.getBoundingClientRect();
              return { last: last ? Math.round(last.bottom) : null, bar: Math.round(bar.top) };
            });
            assert.ok(clear.last !== null && clear.last <= clear.bar + 1, `the last row ends at ${clear.last}, under the toolbar at ${clear.bar}`);
            await pressAtCentre(page, toolbar.getByRole('button', { name: portfolio.bulk.clear, exact: true }), 'clear selection');
            await toolbar.waitFor({ state: 'hidden' });
          });
          // Archive one listing with a real press; the toast offers Undo, stands clear of the launcher and
          // the toolbar's place; Undo restores it. Archive again: the Archived view marks it and restores it per row.
          await step(`${tag}: archive, Undo, Archived view, per-row Restore`, async () => {
            await goTo(page, locale, '/dashboard');
            const rows = page.locator('[data-listing]').filter({ visible: true });
            const count = await rows.count();
            const archiveFirst = async () => {
              await pressAtCentre(page, page.locator('[data-listing]').filter({ visible: true }).first().getByRole('checkbox').first(), 'select a row');
              const toolbar = page.getByRole('toolbar', { name: portfolio.bulk.toolbar, exact: true });
              await pressAtCentre(page, toolbar.getByRole('button', { name: portfolio.bulk.archive, exact: true }), 'archive');
              const confirm = page.getByRole('alertdialog');
              await pressAtCentre(page, confirm.getByRole('button', { name: portfolio.bulk.archive, exact: true }), 'confirm archive');
              await confirm.waitFor({ state: 'hidden' });
            };
            await archiveFirst();
            const toast = page.locator('[data-sonner-toast]').filter({ hasText: fill(portfolio.bulk.archived_one ?? portfolio.bulk.archived_other, { count: 1 }).slice(0, 8) }).first();
            await toast.waitFor({ timeout: 10_000 });
            // Sonner slides a toast in from the edge; measure once it has come to rest (or fail with its box).
            const measure = () => toast.evaluate((element) => {
              const box = element.getBoundingClientRect();
              const launcher = document.querySelector('[data-guide-launcher]')?.getBoundingClientRect();
              const inView = box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
              const title = element.querySelector('[data-title]')?.textContent?.trim() ?? '';
              const toaster = element.closest('[data-sonner-toaster]');
              const host = element.closest('[data-toast-host]');
              const fixedAncestor = (() => { for (let node = toaster?.parentElement; node; node = node.parentElement) { const style = getComputedStyle(node); if (style.transform !== 'none' || style.filter !== 'none' || style.contain !== 'none' || style.containerType !== 'normal' || style.willChange.includes('transform')) return `${node.tagName.toLowerCase()}#${node.id}.${[...node.classList].join('.')} t=${style.transform} c=${style.contain} ct=${style.containerType}`; } return 'none'; })();
              const debug = { toaster: toaster ? [...toaster.getBoundingClientRect().toJSON ? Object.values(toaster.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round) : []] : null, host: host?.parentElement ? `${host.parentElement.tagName.toLowerCase()}#${host.parentElement.id}` : null, toasts: [...(toaster?.querySelectorAll('[data-sonner-toast]') ?? [])].map((toast) => `${toast.getAttribute('data-index')}/${toast.getAttribute('data-front')}/${toast.getAttribute('data-expanded')}/${toast.style.getPropertyValue('--offset')}`), fixedAncestor, scrollY: Math.round(scrollY), y: toaster?.getAttribute('data-y-position') };
              return { inView, debug, box: [box.left, box.top, box.right, box.bottom].map(Math.round), view: [innerWidth, innerHeight], overLauncher: Boolean(launcher && launcher.width && box.left < launcher.right && launcher.left < box.right && box.top < launcher.bottom && launcher.top < box.bottom), title };
            });
            let placed = await measure();
            for (let tries = 0; !placed.inView && tries < 20; tries += 1) { await page.waitForTimeout(100); placed = await measure(); }
            assert.ok(placed.inView, `the archive toast leaves the viewport (box ${placed.box}, window ${placed.view}, ${JSON.stringify(placed.debug)})`);
            assert.ok(!placed.overLauncher, 'the archive toast covers the launcher');
            assert.ok(!/[.。]$/.test(placed.title), `the toast title "${placed.title}" ends with a full stop`);
            await pressAtCentre(page, toast.getByRole('button', { name: common.actions.undo, exact: true }), 'Undo');
            await until(async () => (await page.locator('[data-listing]').filter({ visible: true }).count()) === count, 'Undo brings the listing back');
            await archiveFirst();
            await goTo(page, locale, '/dashboard?archived=true');
            const archivedRows = page.locator('[data-listing]').filter({ visible: true });
            await archivedRows.first().waitFor();
            const view = await page.evaluate(() => ({
              badges: [...document.querySelectorAll('[data-listing]')].filter((row) => row.getBoundingClientRect().height > 0 && row.querySelector('[data-archived-badge]')).length,
              rows: [...document.querySelectorAll('[data-listing]')].filter((row) => row.getBoundingClientRect().height > 0).length,
              checklist: document.querySelectorAll('[data-setup-checklist]').length,
              actions: document.querySelectorAll('[data-guide="portfolio.add"], [data-guide="portfolio.export"], a[href="/dashboard/import"]#app-main *').length,
            }));
            assert.equal(view.badges, view.rows, 'not every archived row carries its badge');
            assert.equal(view.checklist, 0, 'the setup checklist shows in the Archived view');
            assert.equal(await page.locator('#app-main [data-guide="portfolio.add"], #app-main [data-guide="portfolio.export"]').filter({ visible: true }).count(), 0, 'Add or Export in the Archived view');
            await pressAtCentre(page, archivedRows.first().locator('[data-row-restore]'), 'per-row Restore');
            await until(async () => (await page.locator('[data-listing]').filter({ visible: true }).count()) === 0, 'the restored listing leaves the Archived view');
            await goTo(page, locale, '/dashboard');
            assert.equal(await page.locator('[data-listing]').filter({ visible: true }).count(), count, 'the listing is back in the active view');
          });
          // The single remove window names the listing, offers Archive instead, and starts on Cancel.
          await step(`${tag}: remove window`, async () => {
            await goTo(page, locale, '/dashboard');
            const href = await page.locator('[data-guide="portfolio.row-link"]').first().getAttribute('href');
            await goTo(page, locale, href.split('?')[0]);
            await pressAtCentre(page, page.locator('#app-main button').filter({ hasText: listing.actions.remove }).first(), 'Remove');
            const dialog = page.locator('[data-remove-listing]');
            await dialog.waitFor();
            await settle(page, 300);
            const state = await dialog.evaluate((element) => ({ bdi: Boolean(element.querySelector('bdi[dir="ltr"]')), instead: Boolean(element.querySelector('[data-archive-instead]')), focus: document.activeElement?.textContent?.trim() ?? '' }));
            assert.ok(state.bdi, 'the package name is not isolated left to right');
            assert.ok(state.instead, 'no Archive instead');
            assert.equal(state.focus, common.actions.cancel, 'focus does not start on Cancel');
            await page.keyboard.press('Escape');
            await dialog.waitFor({ state: 'hidden' });
          });
          // The Approved until picker has month and year selects.
          await step(`${tag}: date picker month and year`, async () => {
            await goTo(page, locale, '/dashboard');
            const href = await page.locator('[data-guide="portfolio.row-link"]').first().getAttribute('href');
            await goTo(page, locale, `${href.split('?')[0]}?tab=extensions`);
            await pressAtCentre(page, page.locator('[data-guide="extensions.add"]').first(), 'Record extension');
            const form = page.getByRole('dialog').last();
            await form.waitFor();
            await form.locator('[data-guide="extension-form.state"] [role="combobox"]').click();
            await page.getByRole('option', { name: listing.extensions.states.approved, exact: true }).click();
            await pressAtCentre(page, form.locator('[data-guide="extension-form.until"] button').first(), 'open the date picker');
            const picker = page.locator('[data-date-picker]');
            await picker.waitFor();
            assert.ok((await picker.locator('[role="combobox"]').count()) >= 2, 'no month and year selects');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            const discard = page.getByRole('alertdialog').getByRole('button', { name: common.actions.discard, exact: true });
            if (await discard.isVisible().catch(() => false)) await discard.click();
          });
          // In Add listing, the error summary keeps its box while a field is repaired, and a removed
          // form factor comes back with Undo.
          await step(`${tag}: Add listing validation and Undo`, async () => {
            await goTo(page, locale, '/dashboard');
            await pressAtCentre(page, page.locator('[data-guide="portfolio.add"]').filter({ visible: true }).first(), 'Add listing');
            const form = page.getByRole('dialog').last();
            await form.waitFor();
            await pressAtCentre(page, form.locator('[data-guide="listing-form.submit"]'), 'Save with empty fields');
            const summary = form.locator('[data-error-summary]');
            await summary.waitFor();
            const measure = () => form.evaluate((root) => {
              const box = root.querySelector('[data-error-summary]').getBoundingClientRect();
              const submit = root.querySelector('[data-guide="listing-form.submit"]').getBoundingClientRect();
              return { height: Math.round(box.height), submit: Math.round(submit.top) };
            });
            const first = await measure();
            await form.locator('[data-guide="listing-form.title"] input').first().fill('Audit app');
            await settle(page, 300);
            const second = await measure();
            assert.equal(second.height, first.height, `the summary changed height (${first.height} → ${second.height}) between two submits`);
            assert.equal(second.submit, first.submit, 'the form moved under the cursor between two submits');
            assert.ok(await form.locator('[data-error-summary] [data-fixed]').count() >= 1, 'the repaired entry is not marked as fixed');
            const block = form.locator('[data-form-factor]').first();
            await block.locator('[data-guide="listing-form.target-sdk"] input').first().fill('34');
            await pressAtCentre(page, block.locator('[data-remove-form-factor]'), 'remove the form factor');
            const removed = form.locator('[data-removed-form-factor]').first();
            await removed.waitFor();
            await pressAtCentre(page, removed.getByRole('button').first(), 'Undo the removal');
            assert.equal(await form.locator('[data-guide="listing-form.target-sdk"] input').first().inputValue(), '34', 'Undo did not bring the value back');
            await page.keyboard.press('Escape');
            const discard = page.getByRole('alertdialog').getByRole('button', { name: common.actions.discard, exact: true });
            if (await discard.isVisible().catch(() => false)) await discard.click();
          });
          // On Reminders the save bar lifts the launcher; it never stands on the bar.
          await step(`${tag}: Reminders save bar and launcher`, async () => {
            await goTo(page, locale, '/dashboard/settings/reminders');
            await pressAtCentre(page, page.locator('[data-guide="reminders.stages"] [data-stage] button').first(), 'remove a stage');
            const bar = page.locator('[data-reminder-save-bar]');
            await bar.waitFor();
            await settle(page, 400);
            const placed = await page.evaluate(() => {
              const launcher = document.querySelector('[data-guide-launcher]');
              const save = document.querySelector('[data-reminder-save-bar]').getBoundingClientRect();
              if (!launcher || launcher.getBoundingClientRect().width === 0) return { ok: true };
              const box = launcher.getBoundingClientRect();
              return { ok: box.bottom <= save.top + 1 || launcher.hasAttribute('data-covering'), box: Math.round(box.bottom), bar: Math.round(save.top) };
            });
            assert.ok(placed.ok, `the launcher (bottom ${placed.box}) stands on the save bar (top ${placed.bar})`);
            await pressAtCentre(page, bar.locator('button').filter({ hasText: common.actions.discard }).first(), 'Discard');
          });
        } finally {
          await session.close();
        }
      }
    }
  }
  // The import guide's "Add your file" card leaves the file button free; every card 8 px inside.
  for (const size of AUDIT_SIZES) {
    await step(`import guide card at ${size.width}×${size.height}`, async () => {
      const session = await openAs(browser, variantOf('en', 'light', size), { email: `dash-act-empty@example.test`, errors });
      const { page } = session;
      try {
        await goTo(page, 'en', '/dashboard?guide=import-a-portfolio-from-csv');
        const card = page.locator('[data-guide-card]');
        await card.waitFor({ timeout: 15_000 });
        problems.push(...(await cardInsideProblems(page, `import guide ${size.width} step 1`)));
        await pressAtCentre(page, card.locator('[data-guide-do]'), 'Do it for me');
        await page.waitForURL((url) => url.pathname === '/dashboard/import');
        await page.locator('[data-guide-card][data-guide-step="template"]').waitFor({ timeout: 10_000 });
        await settle(page, 500);
        problems.push(...(await cardInsideProblems(page, `import guide ${size.width} template`)));
        await pressAtCentre(page, page.locator('[data-guide-card] [data-guide-next]'), 'Next');
        await page.locator('[data-guide-card][data-guide-step="file"]').waitFor({ timeout: 10_000 });
        await settle(page, 500);
        problems.push(...(await cardInsideProblems(page, `import guide ${size.width} file`)));
        const covered = await page.evaluate(() => {
          const card = document.querySelector('[data-guide-card]').getBoundingClientRect();
          const button = document.querySelector('[data-file-dropzone] button')?.getBoundingClientRect();
          return Boolean(button && card.left < button.right - 1 && button.left < card.right - 1 && card.top < button.bottom - 1 && button.top < card.bottom - 1);
        });
        assert.ok(!covered, 'the card covers the Choose a CSV file button');
        await pressAtCentre(page, page.locator('[data-guide-card] [data-guide-stop]'), 'stop the guide');
      } finally {
        await session.close();
      }
    });
  }
  // The shell skeleton shows the real sidebar's groups and counts while the session loads. Contact support is left out:
  // only the server knows whether this site has a support inbox, so that link appears after the answer.
  await step('shell skeleton matches the sidebar', async () => {
    const session = await openAs(browser, variantOf('en', 'light', AUDIT_SIZES[0]), { email: 'dash-full@example.test', errors });
    const { page, context } = session;
    try {
      await context.route('**/api/auth/get-session**', async (route) => { await new Promise((resolve) => setTimeout(resolve, 2_500)); await route.continue(); });
      await page.goto(`${ORIGIN}/dashboard/import`);
      const skeleton = page.locator('[data-skeleton-nav]');
      await skeleton.waitFor({ timeout: 10_000 });
      const placeholders = await skeleton.evaluate((root) => [...root.querySelectorAll('[data-skeleton-nav-group]')].map((group) => group.querySelectorAll('[data-skeleton-nav-link]').length));
      await page.locator('aside.app-sidebar [data-sidebar-heading]').first().waitFor({ timeout: 20_000 });
      const real = await page.evaluate(() => [...document.querySelectorAll('aside.app-sidebar [data-sidebar-heading]')].map((heading) => heading.parentElement.querySelectorAll('a[href], button:not([data-guide="nav.support"])').length));
      assert.deepEqual(placeholders, real, `skeleton ${JSON.stringify(placeholders)} ≠ sidebar ${JSON.stringify(real)}`);
    } finally {
      await session.close();
    }
  });
}

const PARTS = ['matrix', 'cls', 'show-me', 'actions', 'audit', 'bugs', 'dialogs'];

export async function dashboardQa({ browser, errors, dir, run }) {
  mkdirSync(`${dir}/dashboard`, { recursive: true });
  const parts = (process.env.QA_DASHBOARD_PART || PARTS.join(',')).split(',').map((name) => name.trim());
  // A misspelt part would run nothing and pass.
  const unknownParts = parts.filter((name) => !PARTS.includes(name));
  assert.deepEqual(unknownParts, [], `QA_DASHBOARD_PART: unknown ${unknownParts.join(', ')}; the parts are ${PARTS.join(', ')}`);
  const problems = [];
  const results = { cls: [], views: 0, actions: [], audit: [], bugs: [], dialogs: [] };
  // Every part runs; their problems are reported together (a part that stops early is one problem, not the end).
  const part = (name, suite) => run(name, suite).catch((error) => problems.push(`${name} stopped: ${String(error?.message ?? error).split('\n').slice(0, 4).join(' / ')}`));
  if (parts.includes('matrix')) await part('dashboard-matrix', async () => { results.views = await matrix({ browser, errors, dir, problems }); });
  if (parts.includes('cls')) await part('dashboard-cls', () => layoutShift({ browser, errors, problems, results: results.cls }));
  if (parts.includes('show-me')) await part('dashboard-show-me', () => showMe({ browser, errors, problems }));
  if (parts.includes('actions')) await part('dashboard-actions', () => actions({ browser, errors, dir, problems, log: results.actions }));
  if (parts.includes('audit')) await part('dashboard-audit', () => audit({ browser, errors, problems, log: results.audit }));
  if (parts.includes('bugs')) await part('dashboard-bugs', () => dashboardBugs({ browser, errors, problems, log: results.bugs }));
  if (parts.includes('dialogs')) await part('dashboard-dialogs', () => dashboardDialogs({ browser, errors, problems, log: results.dialogs }));
  writeFileSync(`${dir}/dashboard/results.json`, JSON.stringify({ doubles: DOUBLES, parts, ...results, problems }, null, 2));
  if (problems.length) throw new Error(`${problems.length} problem(s):\n${[...new Set(problems)].slice(0, 80).join('\n')}`);
}
