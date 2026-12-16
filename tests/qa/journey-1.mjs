// Journey 1: a visitor checks three apps and keeps them in an account.
//
// Landing → hero "check" link → `/deadline-check` → three apps (two phone/tablet levels and one Android XR target, so the
// answers differ) → the calculator's status per app is read from `data-status` → "Save these to an account", the
// package names typed with the keyboard alone (the panel moves focus to the first field, Tab between fields, Enter
// submits) → `/signup` → a fresh account → `/dashboard`, where `DeadlineCheckImport` turns the hand-off into listings.
// Asserted: the import toast names three apps, the portfolio holds exactly those three package names, and each listing's
// status equals the status the calculator showed for that app.
import assert from 'node:assert/strict';
import { heading, pathIs, shows } from './helpers.mjs';
import { CROSS, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const JOURNEY = 1;
const PASSWORD = 'disposable-journey-only-123456';

/** i18next interpolation and plural keys, enough for the strings read here. */
const fill = (template, values = {}) => template.replace(/\{\{\s*-?\s*(\w+)\s*\}\}/g, (_, key) => String(values[key] ?? ''));
const plural = (node, key, count, locale) => node[`${key}_${new Intl.PluralRules(locale).select(count)}`] ?? node[`${key}_other`];

async function until(check, label, timeout = 20_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}

/** The three apps: the Android XR row meets the QA fixture rule (seed.ts), so it is "due"; the others differ by level. */
const apps = (variant, stamp) => [
  { title: 'J1 Alpha', level: '34', formFactor: 'phone_tablet', packageName: `com.qa.j1${variant.name}${stamp}.alpha` },
  { title: 'J1 Beta', level: '36', formFactor: 'phone_tablet', packageName: `com.qa.j1${variant.name}${stamp}.beta` },
  { title: 'J1 Gamma', level: '34', formFactor: 'xr', packageName: `com.qa.j1${variant.name}${stamp}.gamma` },
];

/** Fill the calculator's rows; returns the status each result card shows, by app title. */
async function check(page, variant, rows) {
  const dc = say(variant, 'deadlineCheck');
  const common = say(variant, 'common');
  for (const [index, app] of rows.entries()) {
    if (index > 0) await page.getByRole('button', { name: dc.form.add, exact: true }).click();
    await page.getByLabel(dc.form.name, { exact: true }).nth(index).fill(app.title);
    if (app.formFactor !== 'phone_tablet') {
      await page.getByRole('combobox', { name: dc.form.formFactor, exact: true }).nth(index).click();
      await page.getByRole('option', { name: common.formFactor[app.formFactor], exact: true }).click();
    }
    await page.getByLabel(dc.form.level, { exact: true }).nth(index).fill(app.level);
  }
  const results = page.locator('[data-results] li[data-result]');
  await until(async () => (await results.count()) === rows.length, 'one result per app');
  const shown = new Map();
  for (const app of rows) {
    const card = results.filter({ has: page.getByRole('heading', { name: app.title, exact: true }) });
    shown.set(app.title, await card.locator('[data-status]').first().getAttribute('data-status'));
  }
  return shown;
}

/** The sign-up form, retried past the auth endpoints' per-client limit (three in ten seconds). */
async function signUp(page, variant, email) {
  const auth = say(variant, 'auth');
  await page.locator('#name').fill('Journey One');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  for (let attempt = 0; ; attempt += 1) {
    await page.getByRole('button', { name: auth.signup.submit, exact: true }).click();
    const outcome = await Promise.race([
      page.waitForURL(url => url.pathname !== '/signup', { timeout: 30_000 }).then(() => 'left'),
      page.getByText(auth.ux.rateLimited).first().waitFor({ timeout: 30_000 }).then(() => 'limited'),
    ]);
    if (outcome === 'left') return;
    assert.ok(attempt < 6, 'sign-up kept being rate limited');
    await page.waitForTimeout(11_000);
  }
}

export async function journey({ browser, errors, dir, variant }) {
  const landing = say(variant, 'landing');
  const dc = say(variant, 'deadlineCheck');
  const auth = say(variant, 'auth');
  const portfolio = say(variant, 'portfolio');
  const stamp = Date.now();
  const rows = apps(variant, stamp);
  const email = `j1-${variant.name}-${stamp}@example.test`;
  const { page, close } = await openAs(browser, variant, { errors });
  try {
    // Landing → the deadline check through the hero's own link.
    await go(page, variant, '/');
    await layoutHolds(page, variant, 'landing');
    await shot(page, dir, JOURNEY, variant, '01-landing');
    const hero = page.getByRole('main').locator('a[href^="/deadline-check"]').first();
    assert.equal((await hero.innerText()).trim(), landing.hero.check, 'the hero link is the deadline check');
    await hero.click();
    await pathIs(page, '/deadline-check');
    await heading(page, dc.hero.title);
    await layoutHolds(page, variant, 'deadline check');

    // Three apps, the most the check takes: the add button gives way to the limit line.
    const calculated = await check(page, variant, rows);
    await page.locator('[data-limit]').getByText(fill(plural(dc.form, 'limit', 3, variant.locale), { count: 3 })).waitFor();
    assert.equal(await page.getByRole('button', { name: dc.form.add, exact: true }).count(), 0, 'no fourth app');
    assert.ok(new Set(calculated.values()).size >= 2, `the three apps get different answers (${[...calculated.values()]})`);
    await layoutHolds(page, variant, 'deadline check with three results');
    await shot(page, dir, JOURNEY, variant, '02-calculated');

    // Save, keyboard alone: Enter on the opener, focus lands in the first package field, Tab, Enter submits.
    await page.getByRole('heading', { name: dc.save.title, exact: true }).waitFor();
    await page.getByRole('button', { name: dc.save.open, exact: true }).focus();
    await page.keyboard.press('Enter');
    const packageField = app => page.getByLabel(fill(dc.save.packageName, { app: app.title }), { exact: true });
    await until(() => packageField(rows[0]).evaluate(field => field === document.activeElement), 'focus moves to the first package field');
    for (const [index, app] of rows.entries()) {
      if (index > 0) await page.keyboard.press('Tab');
      assert.ok(await packageField(app).evaluate(field => field === document.activeElement), `Tab reaches the package field of ${app.title}`);
      await page.keyboard.type(app.packageName);
    }
    for (const app of rows) assert.equal(await packageField(app).inputValue(), app.packageName);
    await shot(page, dir, JOURNEY, variant, '03-save');
    await page.keyboard.press('Enter');

    // Sign-up: on wide screens the value panel says the checked apps come along (the panel is hidden below `lg`).
    await pathIs(page, '/signup');
    await page.getByRole('heading', { level: 1, name: auth.signup.title, exact: true }).waitFor();
    if (variant.width >= 1024) await shows(page, auth.signup.valueItems.fromCheck);
    await layoutHolds(page, variant, 'sign-up');
    await shot(page, dir, JOURNEY, variant, '04-signup');
    await signUp(page, variant, email);

    // The dashboard creates the three listings once and says so.
    await pathIs(page, '/dashboard');
    await shows(page, fill(plural(portfolio.deadlineCheckImport, 'created', 3, variant.locale), { count: 3 }));
    await heading(page, portfolio.title);
    const listings = page.locator('main [data-listing]');
    await until(async () => (await listings.count()) === 3, 'three listings on the portfolio');
    for (const app of rows) {
      const row = listings.filter({ hasText: app.packageName });
      assert.equal(await row.count(), 1, `listing ${app.packageName}`);
      const status = await row.locator('[data-status]').first().getAttribute('data-status');
      assert.equal(status, calculated.get(app.title), `${app.title}: the portfolio status equals the calculator's`);
    }
    await layoutHolds(page, variant, 'portfolio');
    await shot(page, dir, JOURNEY, variant, '05-portfolio');

    // A reload never imports the apps twice: the hand-off was cleared.
    await page.reload();
    await heading(page, portfolio.title);
    await until(async () => (await listings.count()) === 3, 'still three listings after a reload');
  } finally { await close(); }
}

/** The landing and the calculator in the other two language/theme/width crossings. */
export async function cross({ browser, errors, dir }) {
  for (const variant of CROSS) {
    const dc = say(variant, 'deadlineCheck');
    const { page, close } = await openAs(browser, variant, { errors });
    try {
      await go(page, variant, '/');
      await layoutHolds(page, variant, 'landing');
      await shot(page, dir, JOURNEY, variant, 'cross-landing');
      await go(page, variant, '/deadline-check');
      await heading(page, dc.hero.title);
      await check(page, variant, apps(variant, Date.now()));
      await layoutHolds(page, variant, 'deadline check');
      await shot(page, dir, JOURNEY, variant, 'cross-calculated');
    } finally { await close(); }
  }
}
