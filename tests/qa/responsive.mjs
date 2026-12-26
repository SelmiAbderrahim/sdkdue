// Every signed-in page from 320 to 1440 px in five languages, left-to-right and right-to-left: the text rules of
// layout-rules.mjs (no sideways scroll, nothing cut off, overlapping or broken), the sidebar from 1024 px and a drawer
// below it, the sidebar's labels and the status chips of Help, and the keyboard path through the skip link, the
// drawer, a dialog and the account menu. One theme: light and dark differ
// in colours only, which axe judges in both (a11y.mjs). Public pages are measured by the public-pages and translations suites.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { ACCOUNTS, noOverflow, open, visit, words } from './helpers.mjs';
import { APP_VIEWS, LISTING_TABS, LOCALES, selfTest, sweep } from './layout-rules.mjs';

const focused = (page, locator) => locator.evaluate(element => element === document.activeElement);
const focusInDialog = page => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')));

/** The help topics that APP_VIEWS leaves out. `unswept` fails the run when Help or the sidebar links to a page that is in neither list. */
const HELP_VIEWS = ['extensions', 'evidence', 'exemptions'].map(topic => `/dashboard/help/${topic}`);

/** Bug 18: each sidebar label whole inside its item, 44 px for one line, and every link in view or the scroll marks set. */
const railProblems = page => page.evaluate(() => {
  const out = [];
  const scroll = document.querySelector('aside.app-sidebar [data-sidebar-scroll]');
  const view = scroll.getBoundingClientRect();
  const items = [...scroll.querySelectorAll('a, button')];
  if (!items.length) out.push('the sidebar has no links');
  for (const item of items) {
    const box = item.getBoundingClientRect();
    if (box.top < view.top - 1 && !scroll.hasAttribute('data-more-above')) out.push(`"${item.textContent}" is above the view without a scroll mark`);
    if (box.bottom > view.bottom + 1 && !scroll.hasAttribute('data-more-below')) out.push(`"${item.textContent}" is below the view without a scroll mark`);
    const label = item.querySelector('[data-sidebar-label]');
    const range = document.createRange();
    range.selectNodeContents(label);
    const parts = [...range.getClientRects()].filter(part => part.width > 0.5);
    if (!parts.length || parts.some(part => part.left < box.left || part.right > box.right || part.top < box.top - 1 || part.bottom > box.bottom + 1) || label.scrollWidth > label.clientWidth + 1) out.push(`"${label.textContent}" does not fit its item`);
    const oneLine = parts.every(part => Math.abs(part.top - parts[0].top) < parts[0].height / 2);
    if (oneLine ? Math.abs(box.height - 44) > 0.5 : box.height < 43.5) out.push(`"${label.textContent}" is ${box.height} px high on ${oneLine ? 'one line' : 'more lines'}`);
  }
  return out;
});

/** Bug 18: Help draws every status chip with its whole word ("Actualización bloqueada"). */
const statusProblems = (page, statuses) => page.evaluate(statuses => Object.entries(statuses).flatMap(([status, word]) => {
  const chip = document.querySelector(`[data-help-status="${status}"] [data-status="${status}"]`);
  if (chip?.textContent !== word) return [`no status chip "${word}"`];
  return [chip, ...chip.querySelectorAll('span')].some(part => part.scrollWidth > part.clientWidth + 1) ? [`status chip "${word}" is cut off`] : [];
}), statuses);

/** The open page at every width, with a picture in en and ar; returns the number of views. */
async function measure(page, { label, path, locale, dir, findings }) {
  let views = 0;
  if (await page.evaluate(() => document.documentElement.dir || 'ltr') !== (locale === 'ar' ? 'rtl' : 'ltr')) findings.push(`${label}: direction`);
  await sweep(page, label, findings, { each: async (width) => {
    views += 1;
    const sidebar = await page.locator('aside').first().isVisible();
    if (sidebar !== width >= 1024) findings.push(`${label}@${width}: sidebar`);
    if (sidebar) findings.push(...(await railProblems(page)).map(problem => `${label}@${width}: sidebar: ${problem}`));
    if (path === '/dashboard/help/statuses') findings.push(...(await statusProblems(page, words('common', locale).deadlineStatus)).map(problem => `${label}@${width}: ${problem}`));
    if (path === '/dashboard/channels') {
      const small = await page.locator('main li button:not([role="switch"])').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect()).filter(box => box.width < 44 || box.height < 44).length);
      if (small) findings.push(`${label}@${width}: ${small} channel buttons under 44px`);
    }
    if ((locale === 'en' || locale === 'ar') && (width === 375 || width === 1440)) await page.screenshot({ path: `${dir}/responsive-${locale}-${width}-${path.replace(/[^a-z0-9]+/gi, '_')}.png`, fullPage: true });
  } });
  return views;
}

/** Pages the sidebar or the Help index links to that the sweep never opened. */
async function unswept(page, opened) {
  const linked = await page.locator('aside a[href], main a[href^="/dashboard/help/"]').evaluateAll(links => links.map(link => new URL(link.href).pathname));
  return [...new Set(linked)].filter(path => !opened.has(path));
}

/** Every page of a regular account, in five languages at 320, 375, 768, 1024 and 1440 px. */
async function layouts(page, dir, findings) {
  await visit(page, '/dashboard?lng=en');
  const first = page.locator('main a[href^="/dashboard/listings/"]').first();
  await first.waitFor();
  const listing = new URL(await first.getAttribute('href'), 'http://web').pathname;
  const opened = new Set();
  let views = 0;
  for (const locale of LOCALES) for (const path of [...APP_VIEWS, ...HELP_VIEWS, ...LISTING_TABS.map(tab => `${listing}${tab}`)]) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await visit(page, `${path}${path.includes('?') ? '&' : '?'}lng=${locale}`);
    await page.locator('main h1').first().waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#app-main [aria-busy="true"], #app-main [data-portfolio-skeleton]'), null, { timeout: 20_000 }).catch(() => {});
    opened.add(new URL(page.url()).pathname);
    views += await measure(page, { label: `${path} ${locale}`, path, locale, dir, findings });
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await visit(page, '/dashboard/help?lng=en');
  await page.locator('main a[href^="/dashboard/help/"]').first().waitFor();
  findings.push(...(await unswept(page, opened)).map(path => `${path}: linked, but not in the sweep`));
  return views;
}

/** The focus comes back in a task after the closed layer has left the page, so this waits for it, but not for long. */
async function focusReturns(page, control, message) {
  const until = Date.now() + 2_000;
  while (!(await focused(page, control)) && Date.now() < until) await page.waitForTimeout(25);
  assert.equal(await focused(page, control), true, message);
}

async function keyboard(page) {
  const common = words('common');
  const channels = words('channels');
  await page.setViewportSize({ width: 1280, height: 800 });
  await visit(page, '/dashboard/settings/channels?lng=en');
  await page.locator('main h1').waitFor();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: common.nav.skip, exact: true });
  assert.equal(await focused(page, skip), true, 'the skip link is first');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('#app-main'))), true, 'the skip link reaches the content');

  const add = page.getByRole('button', { name: channels.add, exact: true }).first();
  await add.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  for (let step = 0; step < 12; step += 1) {
    assert.equal(await focusInDialog(page), true, 'focus stays in the dialog');
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await focusReturns(page, add, 'focus returns to the button that opened the dialog');

  const account = page.locator('aside').getByRole('button', { name: common.preferences.accountMenu, exact: true });
  await account.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: common.nav.preferences, exact: true }).waitFor();
  await page.keyboard.press('Escape');
  // As for the dialogs above: the menu gives focus back when it has closed (its exit animation), not on the key press.
  await page.getByRole('menu').waitFor({ state: 'hidden' });
  await focusReturns(page, account, 'focus returns to the account menu');

  await page.setViewportSize({ width: 375, height: 800 });
  const menu = page.getByRole('button', { name: common.nav.openMenu, exact: true });
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  assert.equal(await focusInDialog(page), true, 'focus moves into the drawer');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await focusReturns(page, menu, 'focus returns to the menu button');
  await noOverflow(page, 'drawer closed');
}

export async function responsive({ browser, errors, dir }) {
  await selfTest(browser);
  const findings = [];
  const as = async (email, suite) => {
    const session = await open(browser, { email, errors });
    try { return await suite(session.page); } finally { await session.close(); }
  };
  const views = await as(ACCOUNTS.viewer, page => layouts(page, dir, findings));
  writeFileSync(`${dir}/responsive.json`, JSON.stringify({ views, findings }, null, 2));
  console.log(`Width sweep: ${views} signed-in views, ${findings.length} findings\n${findings.slice(0, 80).join('\n')}`);
  assert.deepEqual(findings, [], 'responsive layout findings');
  await as(ACCOUNTS.viewer, keyboard);
}
