// Journey 6: a CI pipeline pushes a release.
//
// The seeded account `j6-<variant>@example.test` (empty portfolio) adds a listing in the UI with a phone
// target at API 34 (overdue under the published 2026 rule: 35 for existing apps), then creates a full-access API key
// in /dashboard/api-keys (secret shown once). With that key, and no cookie, `PUT /api/v1/listings/{packageName}/
// targets/phone_tablet` raises the target to 36:
// - the response is 200, not created, changed, and the listing is compliant with source `api`;
// - `GET /api/v1/listings/{packageName}` says the same; the listing page (after a reload) shows Compliant, the source
//   "API push from CI", and the History tab exactly one new event, "Form factor changed" by an API key, 34 → 36;
// - the same request again answers 200, not changed, leaves the target's update time as it was and adds no event.
// A request without a key is refused (401).
import assert from 'node:assert/strict';
import { ORIGIN, heading, shows } from './helpers.mjs';
import { CROSS, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const J = 6;
const listingPaths = new Map();

const lookup = (dict, key) => key.split('.').reduce((node, part) => node?.[part], dict);
function tr(dict, key, values = {}) {
  const template = lookup(dict, key);
  assert.equal(typeof template, 'string', `locale key ${key}`);
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, name) => String(values[name] ?? ''));
}

async function rest(method, path, key, body) {
  const headers = { Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) };
  const response = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function createFullKey(page, variant, dir) {
  const t = say(variant, 'apiKeys');
  const common = say(variant, 'common');
  await go(page, variant, '/dashboard/api-keys');
  await heading(page, t.title);
  await layoutHolds(page, variant, 'API keys');
  await page.getByRole('button', { name: t.create.button, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#api-key-name').fill(`QA CI ${variant.name}`);
  await dialog.locator('#api-key-scope').click();
  await page.getByRole('option', { name: t.permissions.full, exact: true }).click();
  await dialog.getByText(t.create.privilegeFull, { exact: true }).waitFor();
  await dialog.getByRole('button', { name: t.create.submit, exact: true }).click();
  const field = dialog.locator('#api-key-secret');
  await field.waitFor();
  const key = await field.inputValue();
  assert.match(key, /^[A-Za-z0-9_-]{24,}$/, 'API key');
  await shot(page, dir, J, variant, '2-api-key');
  await dialog.getByRole('button', { name: t.create.done, exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: common.actions.close, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(!(await page.content()).includes(key), 'the key is shown once');
  return key;
}

/** The History tab's entries (newest first), after a reload so the page reads the server again. */
async function history(page, variant, path) {
  const listing = say(variant, 'listing');
  await go(page, variant, `${path}?tab=history`);
  assert.equal(await page.getByRole('tab', { name: listing.tabs.history, exact: true }).getAttribute('aria-selected'), 'true', 'History tab from the URL');
  const events = page.locator('li[data-event]');
  await events.first().waitFor();
  await page.locator('[data-range]').waitFor();
  return events;
}

export async function journey({ browser, errors, dir, variant }) {
  const t = say(variant, 'portfolio');
  const listing = say(variant, 'listing');
  const common = say(variant, 'common');
  const packageName = `com.qa.journey6.${variant.name}.ci`;
  const title = `QA CI app ${variant.name}`;
  const session = await openAs(browser, variant, { email: `j6-${variant.name}@example.test`, errors });
  try {
    const { page } = session;

    // A listing added in the UI: phone target 34 (overdue).
    await go(page, variant, '/dashboard');
    await heading(page, t.title);
    await page.getByRole('main').getByRole('button', { name: t.actions.add, exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: t.form.addTitle, exact: true }).waitFor();
    await dialog.locator('#listing-title').fill(title);
    await dialog.locator('#listing-package').fill(packageName);
    await dialog.locator('#target-phone_tablet-targetSdk').fill('34');
    await dialog.locator('#target-phone_tablet-versionCode').fill('10');
    await dialog.locator('#target-phone_tablet-versionName').fill('1.0.0');
    await dialog.getByRole('button', { name: t.form.add, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await shows(page, t.form.toast.created);
    await page.locator('main a[href^="/dashboard/listings/"]', { hasText: title }).first().click();
    await page.waitForURL(url => url.pathname.startsWith('/dashboard/listings/'));
    const path = new URL(page.url()).pathname;
    listingPaths.set(variant.name, path);
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
    assert.equal(await page.locator('article[data-target="phone_tablet"] [data-status]').getAttribute('data-status'), 'overdue', 'target 34 is overdue');
    await layoutHolds(page, variant, 'listing before the push');
    await shot(page, dir, J, variant, '1-before');
    let events = await history(page, variant, path);
    const before = await events.count();
    assert.equal(before, 2, 'listing added and form factor added');

    const key = await createFullKey(page, variant, dir);
    const target = `/listings/${packageName}/targets/phone_tablet`;
    const release = { targetSdk: 36, versionCode: 11, versionName: '1.1.0', bundleDate: '2026-12-01' };
    assert.equal((await rest('PUT', target, null, release)).status, 401, 'a push without a key is refused');
    const pre = await rest('GET', `/listings/${packageName}`, key);
    assert.equal(pre.status, 200);
    assert.equal(pre.body.data.targets[0].status, 'overdue', 'GET before the push: overdue');

    // On the live API: a bundle date that has not begun anywhere (later than today at UTC+14) is refused with a
    // validation error naming the field, and nothing changes.
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const refused = await rest('PUT', target, key, { ...release, bundleDate: future });
    assert.equal(refused.status, 422, `a future bundle date is refused: ${JSON.stringify(refused.body)}`);
    assert.equal(refused.body.error.code, 'validation_error');
    assert.ok(JSON.stringify(refused.body.error).includes('bundleDate'), 'the refusal names bundleDate');
    assert.equal((await rest('GET', `/listings/${packageName}`, key)).body.data.targets[0].targetSdk, pre.body.data.targets[0].targetSdk, 'the refused push changed nothing');

    // The push.
    const first = await rest('PUT', target, key, release);
    assert.equal(first.status, 200, `push: ${JSON.stringify(first.body)}`);
    assert.equal(first.body.data.created, false, 'the listing existed');
    assert.equal(first.body.data.changed, true, 'the push changed the target');
    const pushed = first.body.data.listing.targets.find(item => item.formFactor === 'phone_tablet');
    assert.deepEqual([pushed.targetSdk, pushed.versionCode, pushed.versionName, pushed.bundleDate, pushed.source, pushed.status], [36, 11, '1.1.0', '2026-12-01', 'api', 'compliant'], 'pushed target');
    const read = await rest('GET', `/listings/${packageName}`, key);
    assert.equal(read.body.data.status, 'compliant', 'GET after the push: compliant');
    const updatedAt = read.body.data.targets[0].updatedAt;
    assert.ok(updatedAt, 'the push time is recorded');

    // The UI after the push.
    await go(page, variant, path);
    const phone = page.locator('article[data-target="phone_tablet"]');
    await phone.waitFor();
    assert.equal(await phone.locator('[data-status]').getAttribute('data-status'), 'compliant', 'the listing page shows compliant');
    assert.equal(await page.locator('main header [data-status]').first().getAttribute('data-status'), 'compliant', 'headline compliant');
    // The source word shares its line with the time of the push (a nested span), so the match is on the word, not the whole line.
    await phone.getByText(listing.sources.api).waitFor();
    await shot(page, dir, J, variant, '3-after');
    events = await history(page, variant, path);
    assert.equal(await events.count(), before + 1, 'exactly one new event');
    const newest = await events.first().innerText();
    assert.ok(newest.includes(listing.history.types.target_updated), `newest event: form factor changed (${newest.replace(/\s+/g, ' ')})`);
    assert.ok(newest.includes(tr(listing, 'history.by', { actor: listing.history.actors.api_key })), 'by an API key');
    assert.ok(newest.includes(common.formFactor.phone_tablet), 'for the phone target');
    assert.match(await events.first().locator('[data-field="targetSdk"] [data-before]').innerText(), /34/, 'target before: 34');
    assert.match(await events.first().locator('[data-field="targetSdk"] [data-after]').innerText(), /36/, 'target after: 36');
    const byKey = tr(listing, 'history.by', { actor: listing.history.actors.api_key });
    assert.equal(await events.filter({ hasText: byKey }).count(), 1, 'one event by an API key');
    await layoutHolds(page, variant, 'history after the push');
    await shot(page, dir, J, variant, '4-history');

    // The same request again changes nothing.
    const again = await rest('PUT', target, key, release);
    assert.equal(again.status, 200, 'repeat push');
    assert.equal(again.body.data.created, false);
    assert.equal(again.body.data.changed, false, 'the repeat changed nothing');
    const reread = await rest('GET', `/listings/${packageName}`, key);
    assert.equal(reread.body.data.targets[0].updatedAt, updatedAt, 'the target was not written again');
    assert.equal(reread.body.data.status, 'compliant');
    events = await history(page, variant, path);
    assert.equal(await events.count(), before + 1, 'no new event after the repeat');
    assert.equal(await events.filter({ hasText: byKey }).count(), 1, 'still one event by an API key');
  } finally { await session.close(); }
}

/** English dark at 390 px and Arabic light at desktop width: the pushed listing and its history. */
export async function cross({ browser, errors, dir }) {
  const path = listingPaths.get('en');
  assert.ok(path, 'journey 6 opened a listing');
  for (const variant of CROSS) {
    const listing = say(variant, 'listing');
    const session = await openAs(browser, variant, { email: 'j6-en@example.test', errors });
    try {
      const { page } = session;
      await go(page, variant, path);
      await page.locator('article[data-target="phone_tablet"] [data-status="compliant"]').waitFor();
      await layoutHolds(page, variant, 'listing');
      await shot(page, dir, J, variant, 'listing');
      await page.getByRole('tab', { name: listing.tabs.history, exact: true }).click();
      await page.waitForURL(url => url.searchParams.get('tab') === 'history');
      await page.locator('li[data-event]').first().waitFor();
      await layoutHolds(page, variant, 'history');
      await shot(page, dir, J, variant, 'history');
    } finally { await session.close(); }
  }
}
