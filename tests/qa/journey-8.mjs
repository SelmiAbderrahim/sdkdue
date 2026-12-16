// Journey 8: the account. `j8-<variant>@example.test` (demo portfolio) changes language, time zone and theme in
// Preferences and finds all three after a reload; resets the password through "Forgot password" and the link in the mail
// double, signs in with the new password (the old one is refused); then deletes the account from Preferences — a wrong
// password shows the field error and deletes nothing, the new password deletes it. Afterwards every user-scoped table
// holds 0 rows for that user (`/rows?userId=`), the old session is signed out, and another account's rows are exactly as
// before.
import assert from 'node:assert/strict';
import { ORIGIN, authPost, open, pathIs, shows } from './helpers.mjs';
import { CROSS, doubles, go, layoutHolds, linkIn, openAs, say, shot } from './journey-kit.mjs';

/** The language each run switches to, and its name in the language list (`components/ui/language-combobox.tsx`). */
const SWITCH = { en: { lng: 'de', label: 'Deutsch' }, ar: { lng: 'fr', label: 'Français' } };
const ZONE = 'Africa/Tunis';
const OTHER = 'viewer@example.test';
const NEW_PASSWORD = 'disposable-j8-replaced-123456';

/**
 * A context for the variant whose stored language and theme are set only when none is stored yet: the journey's own
 * choices must survive a reload (journey-kit's `openAs` writes them again on every document).
 */
async function openOnce(browser, variant, { email, errors } = {}) {
  const session = await open(browser, { email, width: variant.width, height: variant.height, errors });
  await session.context.addInitScript(([lng, theme]) => {
    try {
      if (!localStorage.getItem('i18nextLng')) localStorage.setItem('i18nextLng', lng);
      if (!localStorage.getItem('sdkdue-theme')) localStorage.setItem('sdkdue-theme', theme);
    } catch { /* storage off */ }
  }, [variant.locale, variant.theme]);
  return session;
}

// After sign-in the account's saved language may reload the page: read once it has settled, again if a navigation won.
async function pageLanguage(page) {
  for (let attempt = 0; ; attempt += 1) {
    await page.waitForLoadState('load');
    try { return await page.evaluate(() => document.documentElement.lang); }
    catch (error) { if (attempt >= 2 || !/context was destroyed|navigation/i.test(String(error))) throw error; }
  }
}
const isDark = page => page.evaluate(() => document.documentElement.classList.contains('dark'));

/** Preferences from the account menu: the sidebar's at desktop width, the navigation drawer's on a phone. */
async function openPreferences(page, variant, common) {
  if (variant.width < 1024) await page.getByRole('button', { name: common.nav.openMenu, exact: true }).click();
  await page.locator('[data-account-menu-trigger]').filter({ visible: true }).first().click();
  await page.getByRole('menuitem', { name: common.nav.preferences, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: common.nav.preferences, exact: true });
  await dialog.locator('#preferences-timezone').waitFor();
  return dialog;
}

/** Close whatever overlay is left (the phone's navigation drawer). */
async function closeOverlays(page) {
  for (let i = 0; i < 3 && (await page.getByRole('dialog').count()) > 0; i += 1) await page.keyboard.press('Escape');
  await page.getByRole('dialog').first().waitFor({ state: 'hidden' }).catch(() => {});
}

async function preferences(page, variant, dir) {
  const target = SWITCH[variant.name];
  const before = say(variant, 'common');
  const after = say({ locale: target.lng }, 'common');
  await go(page, variant, '/dashboard');
  await page.getByRole('heading', { level: 1, name: say(variant, 'portfolio').title, exact: true }).waitFor();
  await layoutHolds(page, variant, 'portfolio');
  assert.equal(await isDark(page), variant.theme === 'dark', 'the run starts in its theme');

  const dialog = await openPreferences(page, variant, before);
  const followBrowser = dialog.getByRole('checkbox', { name: before.preferences.useBrowserTimezone });
  if ((await followBrowser.getAttribute('aria-checked')) === 'true') await followBrowser.click();
  await dialog.locator('#preferences-timezone').click();
  await page.getByRole('combobox', { name: before.controls.search }).fill(ZONE);
  await page.getByRole('option').first().click();
  assert.match(await dialog.locator('#preferences-timezone').innerText(), /Tunis/i, 'the zone is chosen');
  await dialog.locator('#preferences-language').click();
  await page.getByRole('option', { name: target.label, exact: true }).click();
  await shot(page, dir, 8, variant, '1-preferences');
  await dialog.getByRole('button', { name: before.actions.save, exact: true }).click();
  await page.waitForFunction(lng => document.documentElement.lang === lng, target.lng);
  await closeOverlays(page);
  await page.getByRole('heading', { level: 1, name: say({ locale: target.lng }, 'portfolio').title, exact: true }).waitFor();

  // Theme: the header's switch, in the new language.
  const dark = await isDark(page);
  await page.getByRole('button', { name: dark ? after.theme.switchToLight : after.theme.switchToDark, exact: true }).click();
  await page.waitForFunction(wanted => document.documentElement.classList.contains('dark') === wanted, !dark);

  // A fresh load of the app without `?lng=` keeps all three.
  await page.goto(`${ORIGIN}/dashboard`);
  await page.getByRole('heading', { level: 1, name: say({ locale: target.lng }, 'portfolio').title, exact: true }).waitFor();
  assert.equal(await pageLanguage(page), target.lng, 'the language survives a reload');
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
  assert.equal(await isDark(page), !dark, 'the theme survives a reload');
  const again = await openPreferences(page, variant, after);
  assert.equal(await again.locator('#preferences-timezone').isEnabled(), true, 'the saved zone is the account’s, not the browser’s');
  assert.match(await again.locator('#preferences-timezone').innerText(), /Tunis/i, 'the time zone survives a reload');
  await shot(page, dir, 8, variant, '2-preferences-saved');
  await page.keyboard.press('Escape');
  await closeOverlays(page);
}

/** Forgot password → the mail double's link → a new password → sign-in with it. Leaves `page` signed in. */
async function resetPassword(page, context, variant, email, dir) {
  const auth = say(variant, 'auth');
  // Past the auth endpoints' small per-client window (three in ten seconds) before each step.
  await page.waitForTimeout(11_000);
  await go(page, variant, '/forgot-password');
  await page.getByRole('heading', { level: 1, name: auth.forgot.title, exact: true }).waitFor();
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: auth.forgot.submit, exact: true }).click();
  await shows(page, auth.forgot.success);
  await layoutHolds(page, variant, 'forgot password');

  const link = await linkIn(email, '/reset-password/');
  const token = /\/reset-password\/([^/?#]+)/.exec(new URL(link).pathname)?.[1];
  assert.ok(token, 'the reset mail carries a token link');
  await page.waitForTimeout(11_000);
  await go(page, variant, `/reset-password?token=${encodeURIComponent(token)}`);
  await page.getByRole('heading', { level: 1, name: auth.reset.title, exact: true }).waitFor();
  await page.locator('#password').fill(NEW_PASSWORD);
  await page.locator('#confirm').fill(NEW_PASSWORD);
  await shot(page, dir, 8, variant, '3-reset');
  await page.getByRole('button', { name: auth.reset.submit, exact: true }).click();
  await pathIs(page, '/login');

  const old = await authPost(context, 'sign-in/email', { email, password: process.env.QA_PASSWORD });
  assert.equal(old.status(), 401, 'the old password is refused');
  await page.waitForTimeout(11_000);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: auth.login.submit, exact: true }).click();
  await pathIs(page, '/dashboard');
}

const nonZero = tables => Object.entries(tables).filter(([, n]) => n > 0).map(([name]) => name);

async function deleteAccount(page, variant, userId, dir) {
  // The language this session shows (the account's choice or the run's): every word from that language.
  const lng = await pageLanguage(page);
  const common = say({ locale: lng }, 'common');
  const dialog = await openPreferences(page, variant, common);
  await dialog.getByRole('heading', { name: common.preferences.deleteAccount.heading, exact: true }).waitFor();
  await dialog.getByRole('button', { name: common.preferences.deleteAccount.open, exact: true }).click();
  const confirm = page.getByRole('dialog', { name: common.preferences.deleteAccount.title, exact: true });
  await confirm.waitFor();
  const password = confirm.locator('#delete-account-password');
  const submit = confirm.getByRole('button', { name: common.preferences.deleteAccount.confirm, exact: true });

  // Empty, then wrong: a field error each time, nothing deleted.
  await submit.click();
  await confirm.getByText(common.preferences.deleteAccount.passwordRequired, { exact: true }).waitFor();
  await password.fill('not-the-password-123456');
  await submit.click();
  const error = confirm.locator('#delete-account-password-error');
  await error.waitFor();
  assert.ok((await error.innerText()).trim().length > 0, 'the wrong password is named at the field');
  assert.equal(await password.getAttribute('aria-invalid'), 'true');
  if (lng === 'en') assert.equal((await error.innerText()).trim(), 'The password is not correct.');
  const still = await doubles(`/rows?userId=${encodeURIComponent(userId)}`);
  assert.equal(still.tables.user, 1, 'a wrong password deletes nothing');
  await shot(page, dir, 8, variant, '4-delete-refused');

  await password.fill(NEW_PASSWORD);
  await submit.click();
  await page.waitForURL(url => url.pathname === '/', { timeout: 30_000 });
}

export async function journey({ browser, errors, dir, variant }) {
  const email = `j8-${variant.name}@example.test`;
  const own = await doubles(`/rows?email=${encodeURIComponent(email)}`);
  const { userId } = own;
  assert.ok(own.tables.user === 1 && own.tables.play_listing > 0, `${email} exists with its demo portfolio`);
  const owned = nonZero(own.tables);
  const other = await doubles(`/rows?email=${encodeURIComponent(OTHER)}`);
  assert.ok(nonZero(other.tables).length > 1, 'the other account holds rows to compare');

  const first = await openOnce(browser, variant, { email, errors });
  try {
    await preferences(first.page, variant, dir);

    const second = await openOnce(browser, variant, { errors });
    try {
      await resetPassword(second.page, second.context, variant, email, dir);
      await layoutHolds(second.page, { ...variant, locale: await pageLanguage(second.page) }, 'signed in with the new password');
      await deleteAccount(second.page, variant, userId, dir);
    } finally { await second.close(); }

    const gone = await doubles(`/rows?userId=${encodeURIComponent(userId)}`);
    assert.deepEqual(nonZero(gone.tables), [], `every row of the deleted account is gone (it held: ${owned.join(', ')})`);
    for (const name of owned) assert.ok(name in gone.tables, `${name} was counted after the deletion`);
    assert.deepEqual((await doubles(`/rows?email=${encodeURIComponent(OTHER)}`)).tables, other.tables, 'another account’s rows are untouched');

    // The first browser's session ended with the account; signing in again fails.
    await first.page.goto(`${ORIGIN}/dashboard`);
    await pathIs(first.page, '/login');
    await shot(first.page, dir, 8, variant, '5-signed-out');
    const again = await authPost(first.context, 'sign-in/email', { email, password: NEW_PASSWORD });
    assert.equal(again.status(), 401, 'the deleted account cannot sign in');
  } finally { await first.close(); }
}

/** English dark at 390 px and Arabic light at desktop width: Preferences with the delete section (never pressed). */
export async function cross({ browser, errors, dir }) {
  for (const variant of CROSS) {
    const session = await openAs(browser, variant, { email: OTHER, errors });
    try {
      const { page } = session;
      const common = say(variant, 'common');
      await go(page, variant, '/dashboard');
      await page.getByRole('heading', { level: 1, name: say(variant, 'portfolio').title, exact: true }).waitFor();
      const dialog = await openPreferences(page, variant, common);
      await dialog.getByRole('heading', { name: common.preferences.deleteAccount.heading, exact: true }).waitFor();
      await layoutHolds(page, variant, 'preferences');
      await shot(page, dir, 8, variant, 'preferences');
      await page.keyboard.press('Escape');
    } finally { await session.close(); }
  }
}
