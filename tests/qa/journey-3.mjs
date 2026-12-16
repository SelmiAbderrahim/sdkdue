// Journey 3: a new account imports a portfolio.
//
// A freshly signed-up account downloads the import template, builds a 40-row CSV from the template's own header row and
// loads it through the file chooser in /dashboard/import: the preview counts 40
// to create, applying writes them. On the portfolio (/dashboard) it filters by client, sorts by title descending (both
// in the URL), selects five rows and archives them through the floating bulk toolbar and its confirmation (15 left in
// the filter, 35 active, 5 archived). It opens a listing and adds a second form factor (Wear OS) through Edit listing,
// records an extension for the phone target and adds evidence; the History tab then lists each change: the CSV
// import's listing and target, and the user's form factor, extension and evidence, nothing else.
import assert from 'node:assert/strict';
import { authPost, heading, shows } from './helpers.mjs';
import { CROSS, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const J = 3;
const ROWS = 40;
const ARCHIVE = 5;
const CLIENTS = ['North Client', 'South Client'];
/** Accounts created by the variant runs, for the cross-variant screenshots. */
const created = new Map();

// i18next quantities: the keys the app formats as numbers (lib/number-interpolation.ts), Latin digits in Arabic.
const QUANTITY = new Set(['count', 'days', 'total', 'used', 'limit', 'max', 'min', 'done', 'success', 'failed', 'skipped', 'remaining', 'shown', 'current', 'added', 'removed', 'existing']);
const numberLocale = locale => (locale === 'ar' ? 'ar-u-nu-latn' : locale);
const lookup = (dict, key) => key.split('.').reduce((node, part) => node?.[part], dict);
/** The app's string for `key` with its plural form and interpolation, as i18next renders it. */
function tr(variant, dict, key, values = {}) {
  let template = lookup(dict, key);
  if (typeof values.count === 'number') template = lookup(dict, `${key}_${new Intl.PluralRules(variant.locale).select(values.count)}`) ?? lookup(dict, `${key}_other`) ?? template;
  assert.equal(typeof template, 'string', `locale key ${key}`);
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, name) => {
    const value = values[name];
    return typeof value === 'number' && QUANTITY.has(name) ? new Intl.NumberFormat(numberLocale(variant.locale)).format(value) : String(value ?? '');
  });
}
const num = (variant, value) => new Intl.NumberFormat(numberLocale(variant.locale)).format(value);

async function readDownload(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}
const pad = i => String(i).padStart(2, '0');
const titleOf = (variant, i) => `QA import ${variant.name} ${pad(i)}`;

/** The import file: the template's header, one phone target per listing (target 30, 35 or 36: overdue, update blocked, compliant). */
function importCsv(variant, header) {
  const value = i => ({
    package_name: `com.qa.journey3.${variant.name}.app${pad(i)}`,
    title: titleOf(variant, i),
    client: CLIENTS[i % 2],
    owner: 'Robin Example',
    owner_email: '',
    developer_account: `QA journey 3 ${variant.name}`,
    form_factor: 'phone_tablet',
    target_sdk: String([30, 35, 36][i % 3]),
    version_code: String(100 + i),
    version_name: `1.${i}.0`,
    bundle_date: '2026-06-30',
    extension_state: '',
    extension_until: '',
    exempt: 'no',
    note: '',
  });
  const lines = [header.join(',')];
  for (let i = 1; i <= ROWS; i += 1) lines.push(header.map(column => value(i)[column] ?? '').join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export async function journey({ browser, errors, dir, variant }) {
  const t = say(variant, 'portfolio');
  const imports = say(variant, 'imports');
  const listing = say(variant, 'listing');
  const common = say(variant, 'common');

  const session = await openAs(browser, variant, { errors });
  try {
    const { page, context } = session;
    // A fresh account (fixture password, so the cross-variant run can sign in again) starts empty.
    const email = `j3-new-${variant.name}-${Date.now()}@example.test`;
    const signUp = await authPost(context, 'sign-up/email', { email, name: 'Robin Example', password: process.env.QA_PASSWORD });
    assert.equal(signUp.status(), 200, 'sign-up');
    await go(page, variant, '/dashboard');
    await heading(page, t.title);
    created.set(variant.name, { email });

    // Import: the template's columns, 40 rows, through the file chooser.
    // An empty portfolio offers the import in the full empty state, or, while the setup checklist is open, in its
    // "Import a CSV file" step (the empty state is then one line).
    const importNames = [t.actions.import, t.setup.steps.portfolio.action].map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    await page.getByRole('main').getByRole('link', { name: new RegExp(`^(${importNames.join('|')})$`) }).first().click();
    await heading(page, imports.page.title);
    await layoutHolds(page, variant, 'import');
    const [templateFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: imports.template.download, exact: true }).click()]);
    const template = (await readDownload(templateFile)).toString('utf8');
    assert.ok(template.startsWith('\uFEFF'), 'the template starts with a UTF-8 BOM');
    const header = template.slice(1).split(/\r?\n/)[0].split(',');
    for (const column of ['package_name', 'form_factor', 'title', 'client', 'target_sdk']) assert.ok(header.includes(column), `template column ${column}`);
    const csv = importCsv(variant, header);
    const name = `journey-3-${variant.name}.csv`;
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: imports.file.upload, exact: true }).click()]);
    await chooser.setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await page.locator('[data-file-name]').filter({ hasText: tr(variant, imports, 'file.chosen', { name }) }).waitFor();
    await page.getByRole('button', { name: imports.preview.action, exact: true }).click();
    const preview = page.locator('[data-import-preview]');
    await preview.getByRole('heading', { name: imports.preview.heading, exact: true }).waitFor();
    assert.equal((await preview.locator('[data-count="create"] dd').innerText()).trim(), num(variant, ROWS), 'preview: 40 to create');
    assert.equal((await preview.locator('[data-count="error"] dd').innerText()).trim(), num(variant, 0), 'preview: no errors');
    await shot(page, dir, J, variant, '2-import-preview');
    await page.getByRole('button', { name: tr(variant, imports, 'apply.action', { count: ROWS }), exact: true }).click();
    await page.getByRole('heading', { name: imports.result.heading, exact: true }).waitFor();
    assert.equal((await page.locator('[data-count="create"] dd').innerText()).trim(), num(variant, ROWS), 'applied: 40 created');
    await page.getByRole('link', { name: imports.result.open, exact: true }).click();
    await page.waitForURL(url => url.pathname === '/dashboard');
    await heading(page, t.title);
    await shows(page, tr(variant, t, 'resultCount', { count: ROWS }));

    // Filter by client (URL state), sort by title descending (URL state).
    const filters = page.locator('#portfolio-filters');
    await page.getByRole('button', { name: t.actions.filters, exact: true }).click();
    await page.locator('#filter-client').click();
    await page.getByRole('option', { name: CLIENTS[0], exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('client') === CLIENTS[0]);
    await filters.getByRole('button', { name: t.actions.done, exact: true }).click();
    await filters.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: tr(variant, t, 'actions.filtersActive', { count: 1 }), exact: true }).waitFor();
    await shows(page, tr(variant, t, 'resultCount', { count: ROWS / 2 }));
    await page.locator('#portfolio-sort').click();
    await page.getByRole('option', { name: t.table.listing, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('sort') === 'title');
    await page.getByRole('button', { name: t.sort.toDescending, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('dir') === 'desc');
    const rows = page.locator('main a[href^="/dashboard/listings/"]');
    // North Client holds the even rows: 40, 38, 36, … from the top.
    const expectedTitles = n => Array.from({ length: n }, (_, index) => titleOf(variant, ROWS - index * 2));
    await page.waitForFunction(first => document.querySelector('main a[href^="/dashboard/listings/"]')?.textContent?.trim() === first, expectedTitles(1)[0]);
    assert.deepEqual((await rows.allInnerTexts()).map(text => text.trim()).slice(0, 6), expectedTitles(6), 'filtered and sorted by title, descending');
    assert.equal(await rows.count(), ROWS / 2, 'only the filtered client');
    await page.reload();
    await page.waitForFunction(first => document.querySelector('main a[href^="/dashboard/listings/"]')?.textContent?.trim() === first, expectedTitles(1)[0]);
    await layoutHolds(page, variant, 'portfolio, filtered and sorted');
    await shot(page, dir, J, variant, '3-portfolio-filtered');

    // Bulk archive the first five rows.
    const archived = expectedTitles(ARCHIVE);
    for (const title of archived) await page.getByRole('checkbox', { name: tr(variant, t, 'table.select', { name: title }), exact: true }).click();
    const toolbar = page.getByRole('toolbar', { name: t.bulk.toolbar, exact: true });
    await toolbar.getByText(tr(variant, t, 'bulk.selected', { count: ARCHIVE }), { exact: true }).waitFor();
    await shot(page, dir, J, variant, '4-bulk-selection');
    await toolbar.getByRole('button', { name: t.bulk.archive, exact: true }).click();
    const confirm = page.getByRole('alertdialog');
    await confirm.getByRole('heading', { name: tr(variant, t, 'bulk.archiveTitle', { count: ARCHIVE }), exact: true }).waitFor();
    await confirm.getByRole('button', { name: t.bulk.archive, exact: true }).click();
    await shows(page, tr(variant, t, 'bulk.archived', { count: ARCHIVE }));
    await toolbar.waitFor({ state: 'detached' });
    await shows(page, tr(variant, t, 'resultCount', { count: ROWS / 2 - ARCHIVE }));
    await page.getByRole('button', { name: tr(variant, t, 'actions.showArchived', { count: ARCHIVE }), exact: true }).waitFor();
    const remaining = (await rows.allInnerTexts()).map(text => text.trim());
    for (const title of archived) assert.ok(!remaining.includes(title), `${title} left the active portfolio`);
    await page.getByRole('button', { name: tr(variant, t, 'actions.showArchived', { count: ARCHIVE }), exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('archived') === 'true');
    await heading(page, t.archivedTitle);
    await page.waitForFunction(count => document.querySelectorAll('main a[href^="/dashboard/listings/"]').length === count, ARCHIVE);
    assert.deepEqual((await rows.allInnerTexts()).map(text => text.trim()).sort(), [...archived].sort(), 'the archived view holds exactly the five');
    await page.getByRole('button', { name: t.actions.showActive, exact: true }).first().click();
    await heading(page, t.title);

    // Open the first remaining listing (QA import … 30: phone target 30, overdue).
    const target = titleOf(variant, ROWS - ARCHIVE * 2);
    await rows.filter({ hasText: target }).first().click();
    await page.waitForURL(url => url.pathname.startsWith('/dashboard/listings/'));
    const listingPath = new URL(page.url()).pathname;
    created.get(variant.name).listingPath = listingPath;
    await page.getByRole('heading', { level: 1, name: target, exact: true }).waitFor();
    assert.equal(await page.locator('article[data-target="phone_tablet"] [data-status]').getAttribute('data-status'), 'overdue', 'imported target 30 is overdue');
    assert.equal(await page.locator('article[data-target]').count(), 1, 'one form factor before the edit');
    await layoutHolds(page, variant, 'listing');

    // A second form factor through Edit listing.
    const wear = common.formFactor.wear_os;
    const phone = common.formFactor.phone_tablet;
    await page.getByRole('button', { name: listing.actions.edit, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: t.form.editTitle, exact: true }).waitFor();
    await dialog.getByRole('button', { name: tr(variant, t, 'form.addNamedFormFactor', { formFactor: wear }), exact: true }).click();
    await dialog.locator('#target-wear_os-targetSdk').fill('34');
    await dialog.locator('#target-wear_os-versionCode').fill('7');
    await shot(page, dir, J, variant, '5-second-form-factor');
    await dialog.getByRole('button', { name: t.form.save, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await shows(page, t.form.toast.saved);
    await page.locator('article[data-target="wear_os"]').waitFor();
    assert.equal(await page.locator('article[data-target="wear_os"] [data-status]').getAttribute('data-status'), 'update_blocked', 'Wear OS at 34 meets 34 for existing apps, not 35 for updates');

    // An extension for the phone target.
    await page.getByRole('tab', { name: listing.tabs.extensions, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('tab') === 'extensions');
    await page.getByRole('button', { name: tr(variant, listing, 'extensions.addFor', { formFactor: phone }), exact: true }).click();
    await dialog.getByRole('heading', { name: listing.extensions.form.addTitle, exact: true }).waitFor();
    await dialog.locator('#extension-note').fill('Requested in Play Console for the QA journey.');
    await dialog.getByRole('button', { name: listing.extensions.form.submit, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await shows(page, listing.extensions.form.saved);
    const phoneExtensions = page.locator('li[data-target="phone_tablet"] li[data-extension]');
    await phoneExtensions.first().waitFor();
    assert.equal(await phoneExtensions.count(), 1, 'one extension on the phone target');
    assert.equal(await page.locator('li[data-target="wear_os"] li[data-extension]').count(), 0, 'none on Wear OS');

    // Evidence.
    await page.getByRole('tab', { name: listing.tabs.evidence, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('tab') === 'evidence');
    await page.getByRole('button', { name: listing.evidence.add, exact: true }).click();
    await dialog.getByRole('heading', { name: listing.evidence.form.title, exact: true }).waitFor();
    await dialog.locator('#evidence-url').fill(`https://example.com/qa/journey-3/${variant.name}/pull/36`);
    await dialog.locator('#evidence-sdk').fill('36');
    await dialog.getByRole('button', { name: listing.evidence.form.submit, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await shows(page, listing.evidence.form.added);
    await page.locator('li[data-evidence]').first().waitFor();
    assert.equal(await page.locator('li[data-evidence]').count(), 1, 'one evidence item');

    // History: every change, each once, newest first.
    await page.getByRole('tab', { name: listing.tabs.history, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('tab') === 'history');
    const events = page.locator('li[data-event]');
    await events.first().waitFor();
    const types = listing.history.types;
    const by = actor => tr(variant, listing, 'history.by', { actor: listing.history.actors[actor] });
    // Newest first: the three changes made here, then the import's two (same instant, either order).
    const expected = [
      [types.evidence_added, 'user', null],
      [types.extension_added, 'user', phone],
      [types.target_added, 'user', wear],
    ];
    await page.waitForFunction(count => document.querySelectorAll('li[data-event]').length === count, expected.length + 2);
    for (const [index, [type, actor, formFactor]] of expected.entries()) {
      const text = await events.nth(index).innerText();
      assert.ok(text.includes(type), `history ${index + 1}: ${type} (${text.replace(/\s+/g, ' ')})`);
      assert.ok(text.includes(by(actor)), `history ${index + 1}: by ${actor}`);
      if (formFactor) assert.ok(text.includes(formFactor), `history ${index + 1}: ${formFactor}`);
    }
    const imported = [await events.nth(3).innerText(), await events.nth(4).innerText()];
    assert.ok(imported.every(text => text.includes(by('csv'))), 'the import\'s events are by a CSV import');
    assert.ok(imported.some(text => text.includes(types.listing_created)), 'listing added by the import');
    assert.ok(imported.some(text => text.includes(types.target_added) && text.includes(phone)), 'phone target added by the import');
    // The evidence and the second target carry their values.
    assert.ok((await events.nth(0).innerText()).includes(`https://example.com/qa/journey-3/${variant.name}/pull/36`), 'evidence link in the history');
    assert.equal(await events.nth(2).locator('[data-field="targetSdk"] [data-after]').innerText().then(text => /34/.test(text)), true, 'Wear OS target 34 in the history');
    await page.reload();
    assert.equal(await page.getByRole('tab', { name: listing.tabs.history, exact: true }).getAttribute('aria-selected'), 'true', 'the History tab survives a reload');
    await page.waitForFunction(count => document.querySelectorAll('li[data-event]').length === count, expected.length + 2);
    await layoutHolds(page, variant, 'listing history');
    await shot(page, dir, J, variant, '6-history');
  } finally {
    await session.close();
  }
}

/** English dark at 390 px and Arabic light at desktop width: the new account's portfolio, archived view and history. */
export async function cross({ browser, errors, dir }) {
  const account = created.get('en') ?? created.get('ar');
  assert.ok(account?.listingPath, 'journey 3 created an account and opened a listing');
  for (const variant of CROSS) {
    const t = say(variant, 'portfolio');
    const listing = say(variant, 'listing');
    const session = await openAs(browser, variant, { email: account.email, errors });
    try {
      const { page } = session;
      await go(page, variant, '/dashboard?client=North%20Client&sort=title&dir=desc');
      await heading(page, t.title);
      await page.locator('main a[href^="/dashboard/listings/"]').first().waitFor();
      await layoutHolds(page, variant, 'portfolio');
      await shot(page, dir, J, variant, 'portfolio');
      await go(page, variant, '/dashboard?archived=true');
      await heading(page, t.archivedTitle);
      await layoutHolds(page, variant, 'archived');
      await shot(page, dir, J, variant, 'archived');
      await go(page, variant, `${account.listingPath}?tab=history`);
      await page.locator('li[data-event]').first().waitFor();
      assert.equal(await page.getByRole('tab', { name: listing.tabs.history, exact: true }).getAttribute('aria-selected'), 'true');
      await layoutHolds(page, variant, 'history');
      await shot(page, dir, J, variant, 'history');
    } finally { await session.close(); }
  }
}
