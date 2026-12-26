// Shared by the browser suites on the disposable stack: fixture accounts, the app's own English strings (copied into
// the browser image at build), signed-in contexts and a few page measurements.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signIn } from './guide-session.mjs';

export const ORIGIN = 'http://web';
/** Seeded by tests/qa/seed.ts. */
export const ACCOUNTS = {
  empty: 'other@example.test',
  writer: 'writer@example.test',
  viewer: 'viewer@example.test',
  reset: 'reset@example.test',
};
/** The seeded password-reset token of the `reset` account (no mail leaves the stack, so the link is seeded). */
export const RESET_TOKEN = 'qa-reset-token';

export const words = (namespace, locale = 'en') => JSON.parse(readFileSync(`/locales/${locale}/${namespace}.json`, 'utf8'));

// better-auth allows 100 session reads in a window that stays open while requests keep coming: every page opened here
// lets it close after each 20 direct loads.
let loads = 0;
function paced(page) {
  const goto = page.goto.bind(page);
  page.goto = async (...args) => {
    if (++loads % 20 === 0) await page.waitForTimeout(11_000);
    return goto(...args);
  };
  return page;
}
export const visit = (page, path) => page.goto(`${ORIGIN}${path}`);

/** Uncaught exceptions and console errors (a refused request the test provokes is not one). */
export function watch(page, errors) {
  const at = () => new URL(page.url()).pathname;
  page.on('pageerror', error => errors.push(`${at()}: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(`${at()}: ${message.text()}`); });
}

export async function open(browser, { email, width = 1280, height = 800, theme, errors } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US' });
  if (theme) await context.addInitScript(value => localStorage.setItem('sdkdue-theme', value), theme);
  if (email) await signIn(context, ORIGIN, email);
  const page = paced(await context.newPage());
  page.setDefaultTimeout(20_000);
  if (errors) watch(page, errors);
  return { context, page, close: () => context.close() };
}

/** Menus, dialogs and tabs move the focus in a task after the key press or the close, so this waits for it, but not for long. */
export async function takesFocus(page, control, message) {
  const has = () => control.evaluate(element => element === document.activeElement);
  const until = Date.now() + 2_000;
  while (!(await has()) && Date.now() < until) await page.waitForTimeout(25);
  assert.equal(await has(), true, message);
}

export const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
export const shows = (page, text) => page.getByText(text).first().waitFor();
export const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
export const pathIs = (page, pathname) => page.waitForURL(url => url.pathname === pathname);

export async function noOverflow(page, label) {
  assert.ok(await overflow(page) <= 0, `${label}: horizontal page scroll`);
}

/** Retries the auth endpoints' small per-client limit (three in ten seconds). */
export async function authPost(context, path, data) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await context.request.post(`${ORIGIN}/api/auth/${path}`, { headers: { Origin: ORIGIN }, data });
    if (response.status() !== 429 || attempt >= 8) return response;
    await new Promise(resolve => setTimeout(resolve, 10_000));
  }
}

/** Cancel a form dialog, accepting the discard question when the draft was changed. */
export async function cancelDialog(page) {
  const common = words('common');
  await page.getByRole('dialog').getByRole('button', { name: common.actions.cancel, exact: true }).click();
  const discard = page.getByRole('alertdialog').getByRole('button', { name: common.actions.discard, exact: true });
  if (await discard.isVisible()) await discard.click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}
