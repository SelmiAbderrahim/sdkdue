// The signed-in shell: Portfolio, Channels, API keys and GET /api/v1/ping, Help and Preferences. The stack's network is
// internal and the server's egress is strict, so no test message can be delivered: email is logged (no mail key), a
// private destination is refused on save, and a public one cannot be reached.
import assert from 'node:assert/strict';
import { ACCOUNTS, ORIGIN, cancelDialog, heading, noOverflow, open, pathIs, shows, visit, words } from './helpers.mjs';

// Server copy (apps/server/src/lib/i18n.ts), copied so a drift between dictionary and page fails here.
const SERVER = {
  destinationBlocked: 'This destination is not allowed. Use a public HTTPS address.',
  slackDestination: 'Use an HTTPS Slack webhook at hooks.slack.com/services/team/channel/token.',
};
const PUBLIC_WEBHOOK = 'https://93.184.216.34/sdkdue-qa';

function channelSteps(page) {
  const t = words('channels');
  const dialog = page.getByRole('dialog');
  const card = name => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
  return {
    t, dialog, card,
    async add(type, name) {
      await page.getByRole('button', { name: t.add, exact: true }).first().click();
      if (type !== 'email') {
        await dialog.getByRole('combobox', { name: t.form.type }).click();
        await page.getByRole('option', { name: t.types[type], exact: true }).click();
      }
      await dialog.locator('#channel-name').fill(name);
    },
    save: () => dialog.getByRole('button', { name: t.form.add, exact: true }).click(),
    async test(name, ...messages) {
      await page.getByRole('button', { name: `${t.test.button}: ${name}`, exact: true }).click();
      await Promise.any(messages.map(message => shows(page, message)));
    },
    async remove(name) {
      await page.getByRole('button', { name: `${t.remove.action}: ${name}`, exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: t.remove.action, exact: true }).click();
      await card(name).waitFor({ state: 'detached' });
    },
  };
}

async function portfolio(page) {
  const common = words('common');
  const t = words('portfolio');
  await visit(page, '/dashboard?lng=en');
  await heading(page, t.title);
  // Empty portfolio: the setup checklist is open, so the empty state is its one compact line.
  await page.locator('[data-guide="portfolio.empty"]').waitFor();
  const sidebar = page.locator('aside');
  // At a laptop height every link is in view, or the list says there is more; links stay 44 px.
  await page.setViewportSize({ width: 1280, height: 800 });
  const rail = await sidebar.locator('[data-sidebar-scroll]').evaluate((scroll) => {
    const view = scroll.getBoundingClientRect();
    const links = [...scroll.querySelectorAll('a')];
    const hidden = links.filter((link) => { const r = link.getBoundingClientRect(); return r.top < view.top - 1 || r.bottom > view.bottom + 1; }).length;
    return { hidden, marked: scroll.hasAttribute('data-more-above') || scroll.hasAttribute('data-more-below'), short: links.filter((link) => link.getBoundingClientRect().height < 43.5).length };
  });
  assert.ok(rail.hidden === 0 || rail.marked, `${rail.hidden} sidebar link(s) out of view at 800 px without a scroll mark`);
  assert.equal(rail.short, 0, 'sidebar links are 44 px high');
  assert.equal(await sidebar.getByRole('link', { name: common.nav.home, exact: true }).count(), 0, 'Home is in the account menu, not the rail');
  for (const name of [common.nav.portfolio, common.nav.import, common.nav.developerAccounts, common.nav.reminders, common.nav.channels, common.nav.apiKeys, common.nav.apiDocs, common.nav.help]) {
    assert.equal(await sidebar.getByRole('link', { name, exact: true }).count(), 1, `sidebar link ${name}`);
  }
  await visit(page, '/dashboard/settings/channels?lng=en');
  await pathIs(page, '/dashboard/settings/channels');
}

/** The seeded demo portfolio (viewer, never written): statuses, a filter in the URL, a listing's tabs in the URL. */
async function register(page) {
  const t = words('portfolio');
  const listing = words('listing');
  const common = words('common');
  await visit(page, '/dashboard?lng=en');
  await heading(page, t.title);
  const rows = page.locator('main a[href^="/dashboard/listings/"]');
  await rows.first().waitFor();
  assert.ok(await page.locator('main [data-status]').count() > 0, 'statuses are drawn');
  await page.getByRole('button', { name: new RegExp(`^${common.deadlineStatus.overdue}`) }).first().click();
  await page.waitForURL(url => (url.searchParams.get('status') ?? '').includes('overdue'));
  await visit(page, '/dashboard?lng=en');
  const href = await rows.first().getAttribute('href');
  await visit(page, `${href}?lng=en`);
  await page.getByRole('tab', { name: listing.tabs.overview, exact: true }).waitFor();
  await page.getByRole('tab', { name: listing.tabs.history, exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('tab') === 'history');
  await page.reload();
  assert.equal(await page.getByRole('tab', { name: listing.tabs.history, exact: true }).getAttribute('aria-selected'), 'true', 'the tab survives a reload');
}

async function emptyAccount(page) {
  await portfolio(page);
  const channels = channelSteps(page);
  const { t } = channels;
  await heading(page, t.title);
  await shows(page, t.empty);
  await channels.add('email', 'QA account email');
  await channels.save();
  await shows(page, t.toast.created);
  await channels.card('QA account email').getByText(t.accountAddress).waitFor();
  await channels.test('QA account email', t.test.logged);
  await channels.remove('QA account email');
  await shows(page, t.empty);
}

async function channelTypes(page) {
  await visit(page, '/dashboard/settings/channels?lng=en');
  const channels = channelSteps(page);
  const { t, dialog } = channels;
  const common = words('common');
  await heading(page, t.title);

  await channels.add('webhook', 'QA webhook');
  await dialog.locator('#channel-url').fill('https://127.0.0.1/hook');
  await channels.save();
  await dialog.getByText(SERVER.destinationBlocked).first().waitFor();
  await dialog.locator('#channel-url').fill(PUBLIC_WEBHOOK);
  await channels.save();
  const secretField = dialog.getByLabel(t.secret.label, { exact: true });
  await secretField.waitFor();
  assert.equal(await secretField.getAttribute('type'), 'password', 'the signing secret starts masked');
  await dialog.getByRole('button', { name: common.copyValue.show, exact: true }).click();
  const secret = await secretField.inputValue();
  assert.match(secret, /^[0-9a-f]{64}$/, 'signing secret');
  await dialog.getByRole('button', { name: t.secret.done, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  // Shown once: neither the card, the edit form nor a reload holds it again.
  await page.reload();
  await channels.card('QA webhook').waitFor();
  await page.getByRole('button', { name: `${common.actions.edit}: QA webhook`, exact: true }).click();
  await dialog.locator('#channel-url').waitFor();
  const values = await page.locator('input, textarea').evaluateAll(fields => fields.map(field => field.value));
  assert.ok(!(await page.content()).includes(secret) && !values.includes(secret), 'the signing secret is not shown again');
  assert.equal(await dialog.locator('#channel-url').inputValue(), '', 'the destination is write-only');
  await cancelDialog(page);
  await channels.test('QA webhook', t.test.failed.unreachable, t.test.failed.blocked);

  await channels.add('slack', 'QA Slack');
  await dialog.locator('#channel-webhook-url').fill('https://example.com/not-slack');
  await channels.save();
  await dialog.getByText(SERVER.slackDestination).first().waitFor();
  await cancelDialog(page);

  // A well-formed Discord address is checked against the egress policy before it is saved. This
  // stack's network has no outside DNS (`internal: true`), so discord.com does not resolve and the server refuses it
  // with the destination message under the field. Discord sending itself is proven by `make qa-reminders` (doubles).
  await channels.add('discord', 'QA Discord');
  await dialog.locator('#channel-webhook-url').fill('https://discord.com/api/webhooks/1/qa-disposable');
  await channels.save();
  await dialog.getByText(SERVER.destinationBlocked).first().waitFor();
  await cancelDialog(page);

  await channels.add('telegram', 'QA Telegram');
  await dialog.locator('#channel-bot-token').fill('100:qa-disposable-telegram-token');
  await dialog.locator('#channel-chat-id').fill('1');
  await channels.save();
  await channels.card('QA Telegram').waitFor();
  await channels.test('QA Telegram', t.test.failed.unreachable, t.test.failed.blocked);

  await channels.add('email', 'QA team email');
  await dialog.locator('#channel-recipients').fill('second@example.test');
  await channels.save();
  await channels.card('QA team email').getByText(t.pending).waitFor();

  await noOverflow(page, 'channels');
  for (const name of ['QA webhook', 'QA Telegram', 'QA team email']) await channels.remove(name);
  await shows(page, t.empty);
}

async function apiKeys(page) {
  const t = words('apiKeys');
  const common = words('common');
  await visit(page, '/dashboard/api-keys?lng=en');
  await heading(page, t.title);
  await shows(page, t.list.empty);
  await page.getByRole('button', { name: t.create.button, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#api-key-name').fill('QA key');
  await dialog.getByRole('button', { name: t.create.submit, exact: true }).click();
  const field = dialog.locator('#api-key-secret');
  await field.waitFor();
  const key = await field.inputValue();
  assert.match(key, /^sdk_[A-Za-z0-9_-]{32}$/, 'API key');
  await dialog.getByRole('button', { name: t.create.done, exact: true }).click();
  // Not copied: closing asks first.
  await page.getByRole('alertdialog').getByRole('button', { name: common.actions.close, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(!(await page.content()).includes(key), 'the key is shown once');

  const ping = bearer => page.request.get(`${ORIGIN}/api/v1/ping`, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });
  const answer = await ping(key);
  assert.equal(answer.status(), 200, 'ping with the key');
  assert.deepEqual(await answer.json(), { data: { ok: true } });
  assert.equal((await ping()).status(), 401, 'ping without a key');

  await page.getByRole('button', { name: `${t.revoke.button} QA key`, exact: true }).click();
  await dialog.locator('#api-key-revoke-confirm').fill(t.revoke.confirmWord);
  await dialog.getByRole('button', { name: t.revoke.submit, exact: true }).click();
  await page.getByRole('cell').getByText(t.revoked, { exact: true }).waitFor();
  assert.equal((await ping(key)).status(), 401, 'ping with a revoked key');
  await page.getByRole('button', { name: `${t.remove} QA key`, exact: true }).click();
  await shows(page, t.list.empty);
}

async function help(page) {
  const common = words('common');
  await visit(page, '/dashboard/help?lng=en');
  await heading(page, common.nav.help);
  // This stack has no mail key and no support address, so nobody would get a message: no form is offered.
  await page.waitForLoadState('networkidle').catch(() => {});
  assert.equal(await page.getByRole('button', { name: common.support.entryLabel, exact: true }).count(), 0, 'no support form without a support address');
}

async function preferences(page) {
  const en = words('common');
  const fr = words('common', 'fr');
  const dialog = page.getByRole('dialog');
  const openDialog = async t => {
    await page.locator('aside').getByRole('button', { name: t.preferences.accountMenu, exact: true }).click();
    await page.getByRole('menuitem', { name: t.nav.preferences, exact: true }).click();
    await dialog.locator('#preferences-timezone').waitFor();
  };
  const save = async t => {
    await dialog.getByRole('button', { name: t.actions.save, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const language = async label => {
    await dialog.locator('#preferences-language').click();
    await page.getByRole('option', { name: label, exact: true }).click();
  };

  await visit(page, '/dashboard?lng=en');
  await openDialog(en);
  await dialog.getByRole('checkbox', { name: en.preferences.useBrowserTimezone }).click();
  await dialog.locator('#preferences-timezone').click();
  await page.getByRole('combobox', { name: en.controls.search }).fill('Africa/Tunis');
  await page.getByRole('option').first().click();
  await language('Français');
  await save(en);
  await page.waitForFunction(() => document.documentElement.lang === 'fr');
  await heading(page, words('portfolio', 'fr').title);

  await page.reload();
  await heading(page, words('portfolio', 'fr').title);
  await openDialog(fr);
  const zone = () => dialog.locator('#preferences-timezone');
  assert.equal(await zone().isEnabled(), true, 'the saved time zone is read back');
  assert.match(await zone().innerText(), /Tunis/i);
  await dialog.getByRole('checkbox', { name: fr.preferences.useBrowserTimezone }).click();
  await language('English');
  await save(fr);
  await page.waitForFunction(() => document.documentElement.lang === 'en');

  await page.getByRole('button', { name: en.theme.switchToDark, exact: true }).click();
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await page.getByRole('button', { name: en.theme.switchToLight, exact: true }).click();
}

export async function shell({ browser, errors }) {
  const empty = await open(browser, { email: ACCOUNTS.empty, errors });
  try { await emptyAccount(empty.page); } finally { await empty.close(); }
  const writer = await open(browser, { email: ACCOUNTS.writer, errors });
  try {
    await channelTypes(writer.page);
    await apiKeys(writer.page);
    await help(writer.page);
    await preferences(writer.page);
  } finally { await writer.close(); }
  const viewer = await open(browser, { email: ACCOUNTS.viewer, errors });
  try { await register(viewer.page); } finally { await viewer.close(); }
}
