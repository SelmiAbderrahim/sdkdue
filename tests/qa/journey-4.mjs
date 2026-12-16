// Journey 4: reminders. An account with an empty portfolio (`j4-<variant>@example.test`)
// adds a listing whose Android XR target (API 34: meets the 2026 rule, below the fixture's new-upload minimum) is "due" under the QA fixture rule (`qa-fixture-rule`, cycle 2099,
// effective 45 days after the seed day), keeps the reminder stages 30 and 7, emails listing owners, adds a webhook
// channel and confirms the listing owner's address through the link in the mail double. The doubles' clock then runs
// the real reminder job at 09:15 (the account has no time zone, so UTC) on the stage-30 day, once in between (nothing
// is sent) and on the stage-7 day: exactly one grouped message per destination per stage — the account address and the
// confirmed owner in the mail double, the webhook in the doubles' send log — and the listing's Reminders tab shows them.
import assert from 'node:assert/strict';
import { ORIGIN, shows } from './helpers.mjs';
import { CROSS, doubles, go, layoutHolds, linkIn, local, mailTo, openAs, say, shot } from './journey-kit.mjs';

const PUBLIC_WEBHOOK = 'https://93.184.216.34/sdkdue-qa';
const CLIENT = 'QA Journey Client';
// Server copy (apps/server/src/lib/i18n.ts, English): the owner confirmation page an English browser gets.
const OWNER_PAGE = { confirm: 'Confirm owner reminders', button: 'Confirm address', done: 'Address confirmed' };

const fill = (template, values) => template.replace(/{{\s*(\w+)\s*}}/g, (_, key) => String(values[key]));
const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const account = variant => `j4-${variant.name}@example.test`;

/** The fixture rule as a signed-in account reads it (`policy.rules`): its id, version and effective date. */
async function fixtureRule(page) {
  const response = await page.request.get(`${ORIGIN}/api/trpc/policy.rules`);
  assert.equal(response.status(), 200, 'policy.rules');
  const rules = (await response.json()).result.data.json;
  const rule = rules.find(item => item.cycle === '2099' && item.formFactor === 'xr' && item.state === 'published');
  assert.ok(rule?.effectiveDate, 'the QA fixture rule (2099, Android XR) is published');
  return rule;
}

/** Messages that name this journey's listing, per destination. */
async function delivered(variant, title, owner) {
  const named = mail => `${mail.text ?? ''}${mail.html ?? ''}`.includes(title);
  const webhook = (await doubles('/reminders/sent')).filter(entry => entry.channelType === 'webhook' && JSON.stringify(entry.payload ?? {}).includes(title));
  return {
    account: (await mailTo(account(variant))).filter(named),
    owner: (await mailTo(owner)).filter(named),
    webhook,
  };
}
const counts = messages => Object.fromEntries(Object.entries(messages).map(([name, list]) => [name, list.length]));
const run = at => doubles(`/reminders/run?at=${encodeURIComponent(at)}`, { method: 'POST' });

async function addListing(page, variant, snap, { title, packageName, owner }) {
  const p = say(variant, 'portfolio');
  const common = say(variant, 'common');
  await go(page, variant, '/dashboard');
  await page.getByRole('heading', { level: 1, name: p.title, exact: true }).waitFor();
  // The empty state: the full panel, or one line while the setup checklist is open.
  await page.locator('main [data-guide="portfolio.empty"]').waitFor();
  await layoutHolds(page, variant, 'empty portfolio');
  await page.getByRole('button', { name: p.actions.add, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#listing-title').fill(title);
  await dialog.locator('#listing-package').fill(packageName);
  await dialog.locator('#listing-client').fill(CLIENT);
  await dialog.locator('#listing-owner').fill('Lena Owner');
  await dialog.locator('#listing-owner-email').fill(owner);
  await dialog.getByRole('button', { name: fill(p.form.removeFormFactor, { formFactor: common.formFactor.phone_tablet }), exact: true }).click();
  await dialog.getByRole('button', { name: fill(p.form.addNamedFormFactor, { formFactor: common.formFactor.xr }), exact: true }).click();
  await dialog.locator('#target-xr-targetSdk').fill('34');
  await snap('1-listing-form');
  await dialog.getByRole('button', { name: p.form.add, exact: true }).click();
  await shows(page, p.form.toast.created);
  await dialog.waitFor({ state: 'hidden' });
  const link = page.locator('main a[href^="/dashboard/listings/"]').filter({ hasText: title }).filter({ visible: true }).first();
  const href = await link.getAttribute('href');
  assert.ok(href, 'the new listing is in the portfolio');
  return href.split('/').pop().split('?')[0];
}

async function webhookChannel(page, variant, snap, name) {
  const t = say(variant, 'channels');
  await go(page, variant, '/dashboard/settings/channels');
  await page.getByRole('heading', { level: 1, name: t.title, exact: true }).waitFor();
  await page.getByRole('button', { name: t.add, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: t.form.type }).click();
  await page.getByRole('option', { name: t.types.webhook, exact: true }).click();
  await dialog.locator('#channel-name').fill(name);
  await dialog.locator('#channel-url').fill(PUBLIC_WEBHOOK);
  await dialog.getByRole('button', { name: t.form.add, exact: true }).click();
  // Strict egress accepted the destination: the signing secret is shown once.
  await dialog.getByLabel(t.secret.label, { exact: true }).waitFor();
  await dialog.getByRole('button', { name: t.secret.done, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) }).waitFor();
  await layoutHolds(page, variant, 'channels');
  await snap('3-webhook');
}

async function reminderPlan(page, variant) {
  const s = say(variant, 'settings');
  const common = say(variant, 'common');
  await go(page, variant, '/dashboard/settings/reminders');
  await page.getByRole('heading', { level: 1, name: s.reminders.title, exact: true }).waitFor();
  // Day 0 ("On the date") is a fixed stage: shown, never removable, never stored.
  const chips = page.locator('form li[data-stage]:not([data-fixed-stage])');
  await chips.first().waitFor();
  for (const stage of await chips.evaluateAll(items => items.map(item => Number(item.dataset.stage)))) {
    if (stage !== 30 && stage !== 7) await page.locator(`form li[data-stage="${stage}"] button`).click();
  }
  const enabled = page.locator('#reminders-enabled');
  if ((await enabled.getAttribute('aria-checked')) !== 'true') await enabled.click();
  const owners = page.locator('#reminders-owner-email');
  if ((await owners.getAttribute('aria-checked')) !== 'true') await owners.click();
  await page.getByRole('button', { name: common.actions.save, exact: true }).click();
  await shows(page, s.reminders.saved);
  await page.reload();
  await page.locator('#reminders-owner-email[aria-checked="true"]').waitFor();
  assert.deepEqual(await chips.evaluateAll(items => items.map(item => Number(item.dataset.stage))), [30, 7], 'saved stages');
  assert.equal(await page.locator('form li[data-fixed-stage][data-stage="0"] button').count(), 0, 'the day-0 stage cannot be removed');
  assert.equal(await page.locator('#reminders-enabled').getAttribute('aria-checked'), 'true', 'reminders are on');
}

/** The owner address: the link goes out from reminder settings, the owner confirms it in their own browser. */
async function confirmOwner(browser, page, variant, snap, owner) {
  const s = say(variant, 'settings');
  const row = page.locator('[data-owner-addresses] li').filter({ hasText: owner });
  await row.waitFor();
  assert.equal(await row.getAttribute('data-owner-state'), 'unconfirmed', 'the owner address starts unconfirmed');
  await row.getByRole('button', { name: s.reminders.owners.send, exact: true }).click();
  await shows(page, s.reminders.owners.sent);
  await page.locator('[data-owner-addresses] li[data-owner-state="pending"]').filter({ hasText: owner }).waitFor();
  await layoutHolds(page, variant, 'reminder settings');
  await snap('2-reminder-settings');

  const href = local(await linkIn(owner, '/api/owners/confirm'));
  const ownerBrowser = await browser.newContext({ viewport: { width: variant.width, height: variant.height }, locale: variant.locale === 'ar' ? 'ar' : 'en-US' });
  try {
    const ownerPage = await ownerBrowser.newPage();
    const answer = await ownerPage.goto(href);
    assert.equal(answer.status(), 200, 'the confirmation link opens');
    const lang = await ownerPage.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));
    assert.deepEqual(lang, { lang: variant.locale, dir: variant.locale === 'ar' ? 'rtl' : 'ltr' }, 'the confirmation page speaks the browser language');
    const before = await ownerPage.locator('h1').innerText();
    if (variant.locale === 'en') assert.equal(before, OWNER_PAGE.confirm);
    // GET only shows the button (mail scanners change nothing); the press confirms.
    await ownerPage.locator('form button[type="submit"]').click();
    await ownerPage.waitForFunction(text => document.querySelector('h1')?.textContent !== text, before);
    const after = await ownerPage.locator('h1').innerText();
    assert.notEqual(after, before, 'the confirmation page answers the press');
    if (variant.locale === 'en') assert.equal(after, OWNER_PAGE.done);
    // Once only.
    assert.equal((await ownerPage.goto(href)).status(), 404, 'a used link is refused');
  } finally { await ownerBrowser.close(); }
  await page.reload();
  await page.locator('[data-owner-addresses] li[data-owner-state="confirmed"]').filter({ hasText: owner }).waitFor();
}

export async function journey({ browser, errors, dir, variant }) {
  const stamp = Date.now().toString(36);
  const title = `QA Reminder XR ${variant.name} ${stamp}`;
  const packageName = `com.example.qa.reminders${variant.name}${stamp}`;
  const owner = `owner-j4-${variant.name}-${stamp}@example.test`;
  const channel = `QA reminders webhook ${variant.name}`;
  const l = say(variant, 'listing');
  const session = await openAs(browser, variant, { email: account(variant), errors });
  const { page } = session;
  const snap = step => shot(page, dir, 4, variant, step);
  try {
    const listingId = await addListing(page, variant, snap, { title, packageName, owner });
    const rule = await fixtureRule(page);

    // The listing: its Android XR target is due under the fixture rule, with the governing date shown.
    await go(page, variant, `/dashboard/listings/${listingId}`);
    const xr = page.locator('article[data-target="xr"]');
    await xr.locator('[data-status="due"]').waitFor();
    await xr.locator('[data-governing-date]').waitFor();
    await layoutHolds(page, variant, 'listing');

    await reminderPlan(page, variant);
    await confirmOwner(browser, page, variant, snap, owner);
    await webhookChannel(page, variant, snap, channel);

    const base = counts(await delivered(variant, title, owner));
    assert.deepEqual(base, { account: 0, owner: 0, webhook: 0 }, 'nothing is sent before a stage is reached');

    const at = days => `${shift(rule.effectiveDate, -days)}T09:15:00.000Z`;
    await run(at(30));
    const first = await delivered(variant, title, owner);
    assert.deepEqual(counts(first), { account: 1, owner: 1, webhook: 1 }, 'stage 30: one grouped message per destination');
    // A second run the same day sends nothing again.
    await run(`${shift(rule.effectiveDate, -30)}T10:15:00.000Z`);
    await run(at(20));
    assert.deepEqual(counts(await delivered(variant, title, owner)), { account: 1, owner: 1, webhook: 1 }, 'between stages nothing is sent');
    await run(at(7));
    const second = await delivered(variant, title, owner);
    assert.deepEqual(counts(second), { account: 2, owner: 2, webhook: 2 }, 'stage 7: one grouped message per destination');

    // Grouped by client, naming the listing's stage and the rule version, for every destination.
    const stages = second.webhook.map(entry => {
      const groups = entry.payload.data.groups;
      assert.deepEqual(groups.map(group => group.client), [CLIENT], 'one client group');
      const item = groups[0].listings.find(listing => listing.title === title);
      assert.ok(item, 'the webhook names the listing');
      assert.equal(item.formFactor, 'xr');
      assert.equal(item.governingDate, rule.effectiveDate);
      assert.deepEqual(item.rule, { cycle: '2099', version: rule.version });
      return item.stageDays;
    });
    assert.deepEqual(stages, [30, 7], 'webhook stages');
    for (const mail of second.owner) assert.match(`${mail.text ?? ''}${mail.html ?? ''}`, /\/api\/owners\/stop\?o=/, 'an owner reminder carries its stop link');
    for (const mail of second.account) assert.match(`${mail.text ?? ''}${mail.html ?? ''}`, /\/dashboard\/settings\/reminders/, 'an account reminder links to its settings');

    // The listing's Reminders tab shows both stages sent and each message.
    await go(page, variant, `/dashboard/listings/${listingId}?tab=reminders`);
    await page.getByRole('heading', { name: l.reminders.title, exact: true }).waitFor();
    for (const stage of ['30', '7']) await page.locator(`tr[data-stage="${stage}"][data-state="sent"]`).waitFor();
    assert.equal(await page.locator('tr[data-stage="0"]').getAttribute('data-state'), 'upcoming', 'the date itself is still ahead');
    await page.locator('tr[data-log-status="sent"]').nth(3).waitFor();
    assert.equal(await page.locator('tr[data-log-status="sent"]').count(), 4, 'account and webhook, two stages each');
    assert.equal(await page.locator('tr[data-log-status]').count(), 4, 'no other log row');
    assert.equal(await page.getByText(l.reminders.log.owner.sent, { exact: true }).count(), 2, 'the owner copy, once per stage');
    // Channel names are printed isolated (U+2068 … U+2069).
    await page.getByRole('cell').filter({ hasText: channel }).first().waitFor();
    await page.getByRole('cell', { name: l.reminders.log.account, exact: true }).first().waitFor();
    await layoutHolds(page, variant, 'listing reminders');
    await snap('4-listing-reminders');
  } finally { await session.close(); }
}

/** English dark at 390 px and Arabic light at desktop width: reminder settings and the channels of the English run. */
export async function cross({ browser, errors, dir }) {
  for (const variant of CROSS) {
    const session = await openAs(browser, variant, { email: 'j4-en@example.test', errors });
    try {
      const { page } = session;
      await go(page, variant, '/dashboard/settings/reminders');
      await page.getByRole('heading', { level: 1, name: say(variant, 'settings').reminders.title, exact: true }).waitFor();
      await page.locator('[data-owner-addresses] li[data-owner-state="confirmed"]').waitFor();
      await layoutHolds(page, variant, 'reminder settings');
      await shot(page, dir, 4, variant, 'reminder-settings');
      await go(page, variant, '/dashboard/settings/channels');
      await page.getByRole('heading', { level: 1, name: say(variant, 'channels').title, exact: true }).waitFor();
      await layoutHolds(page, variant, 'channels');
      await shot(page, dir, 4, variant, 'channels');
    } finally { await session.close(); }
  }
}
