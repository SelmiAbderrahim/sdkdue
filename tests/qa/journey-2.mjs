// Journey 2: an account at its listing cap.
//
// The seeded `j2-<variant>@example.test` account (tests/qa/seed.ts) holds one listing less than the cap: the demo
// portfolio, and archived listings, which count too. The listing that fills the account is saved from the form; the next
// one is refused with the server's message, the form keeps what was typed, and nothing is written. Then a CSV import
// whose file updates one listing and would add two: the preview explains the limit, marks the two new rows with the same
// message, and offers Apply for the one row that fits. Nothing is applied before Apply is pressed.
import assert from 'node:assert/strict';
import { heading, shows } from './helpers.mjs';
import { CROSS, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const JOURNEY = 2;
/** `ACCOUNT_CAPS.listings` (apps/server/src/lib/account-caps.ts), and the active listings of the demo portfolio. */
const CAP = 500;
const DEMO = 6;

// Server copy (apps/server/src/lib/i18n.ts, `errors.itemLimit`), copied so a drift between dictionary and page fails here.
const SERVER = {
  en: 'This list is full: at most {{max}} entries. Remove one and try again.',
  ar: 'هذه القائمة ممتلئة: {{max}} عنصر كحد أقصى. احذف عنصرًا وحاول مجددًا.',
};

const fill = (template, values = {}) => template.replace(/\{\{\s*-?\s*(\w+)\s*\}\}/g, (_, key) => String(values[key] ?? ''));
const plural = (node, key, count, locale) => node[`${key}_${new Intl.PluralRules(locale).select(count)}`] ?? node[`${key}_other`];
const refusal = variant => fill(SERVER[variant.locale], { max: CAP });

async function until(check, label, timeout = 20_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}

/** The portfolio page, read again from the server: exactly `count` active listings. Returns the rows' text. */
async function portfolioHolds(page, variant, count, label) {
  await go(page, variant, '/dashboard');
  await heading(page, say(variant, 'portfolio').title);
  const rows = page.locator('main [data-listing]');
  await until(async () => (await rows.count()) === count, `${label}: ${count} active listings`);
  return rows.allInnerTexts();
}

/** Fill "Add listing" and press Save; the dialog is still open. */
async function submitListing(page, variant, { title, packageName }) {
  const portfolio = say(variant, 'portfolio');
  await page.getByRole('main').getByRole('button', { name: portfolio.actions.add, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#listing-title').fill(title);
  await dialog.locator('#listing-package').fill(packageName);
  await dialog.locator('#target-phone_tablet-targetSdk').fill('36');
  await dialog.getByRole('button', { name: portfolio.form.add, exact: true }).click();
  return dialog;
}

/** At the cap the form's Save is refused: the server's message, the draft kept. Leaves the dialog open. */
async function refusedAdd(page, variant, packageName) {
  const dialog = await submitListing(page, variant, { title: 'J2 Refused', packageName });
  await shows(page, refusal(variant));
  assert.equal(await dialog.locator('#listing-title').inputValue(), 'J2 Refused', 'the form keeps what was typed');
  assert.equal(await page.getByRole('dialog').count(), 1, 'the form is the only window');
  return dialog;
}

async function closeDraft(page, variant) {
  const common = say(variant, 'common');
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: common.actions.discard, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}

/** A file that updates one listing and would add two: the two new rows are over the cap, the update still fits. */
const overLimitCsv = (existing, stamp) => [
  'package_name,title,form_factor,target_sdk',
  `${existing},J2 renamed ${stamp},phone_tablet,36`,
  `com.qa.j2new${stamp}.one,J2 New One,phone_tablet,36`,
  `com.qa.j2new${stamp}.two,J2 New Two,phone_tablet,35`,
].join('\n');

async function refusedImport(page, variant, csv) {
  const t = say(variant, 'imports');
  await go(page, variant, '/dashboard/import');
  await heading(page, t.page.title);
  await page.locator('#import-csv').fill(csv);
  await page.getByRole('button', { name: t.preview.action, exact: true }).click();
  const preview = page.locator('[data-import-preview]');
  await preview.getByRole('heading', { name: t.preview.heading, exact: true }).waitFor();

  const limit = preview.locator('[data-import-limit]');
  await limit.getByText(t.limit.title, { exact: true }).waitFor();
  await limit.getByText(fill(plural(t.limit, 'body', CAP, variant.locale), { limit: CAP, active: CAP })).waitFor();
  await limit.getByText(fill(plural(t.limit, 'rows', 2, variant.locale), { rows: 2 }).replace(/:$/, '').trim(), { exact: false }).waitFor();

  // One over-limit row does not block the whole file. The journey never presses Apply.
  await until(async () => (await preview.getByText(refusal(variant)).count()) === 2, 'both new rows name the limit');
  const apply = preview.locator('[data-import-apply]');
  await apply.locator('[data-import-skipped]').waitFor();
  const buttons = await apply.getByRole('button').allInnerTexts();
  assert.deepEqual(buttons.map(text => text.trim()), [fill(plural(t.apply, 'action', 1, variant.locale), { count: 1 }), t.preview.again], 'Apply for the one row that fits, and "Preview again"');
}

const packageNames = page => page.locator('main [data-listing] [data-package-name]').evaluateAll(nodes => nodes.map(node => node.textContent));

/** Fill the account up to the cap, be refused in the form, then in the import. */
async function atTheCap({ page, variant, dir, step }) {
  const stamp = Date.now();
  await portfolioHolds(page, variant, DEMO, 'start');
  const last = await submitListing(page, variant, { title: 'J2 Last one', packageName: `com.qa.j2last${stamp}` });
  await last.waitFor({ state: 'hidden' });
  const before = await portfolioHolds(page, variant, DEMO + 1, 'the last listing that fits');
  const [existing] = await packageNames(page);

  const dialog = await refusedAdd(page, variant, `com.qa.j2refused${stamp}`);
  await layoutHolds(page, variant, 'refused listing');
  await shot(page, dir, JOURNEY, variant, `${step}-refused-listing`);
  await closeDraft(page, variant);
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await portfolioHolds(page, variant, DEMO + 1, 'after the refused listing'), before, 'the portfolio is unchanged');

  await refusedImport(page, variant, overLimitCsv(existing, stamp));
  await layoutHolds(page, variant, 'import preview');
  await shot(page, dir, JOURNEY, variant, `${step}-import-preview`);
  assert.deepEqual(await portfolioHolds(page, variant, DEMO + 1, 'after the previewed import'), before, 'nothing was applied without Apply');
}

export async function journey({ browser, errors, dir, variant }) {
  const { page, close } = await openAs(browser, variant, { email: `j2-${variant.locale}@example.test`, errors });
  try { await atTheCap({ page, variant, dir, step: 'cap' }); } finally { await close(); }
}

/** The same two refusals in the other two crossings, on accounts of their own. */
export async function cross({ browser, errors, dir }) {
  for (const variant of CROSS) {
    const { page, close } = await openAs(browser, variant, { email: `j2-cross-${variant.locale}@example.test`, errors });
    try { await atTheCap({ page, variant, dir, step: 'cross' }); } finally { await close(); }
  }
}
