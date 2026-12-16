// Journey 7: a policy rule changes. An account of this run (signed up here, so no other journey counts it) holds a
// listing whose Android XR target meets the QA fixture rule (2099). The rule then asks one level more for new uploads,
// applied by the code behind `make policy-rules-apply` (tests/qa/doubles.ts): the preview counts the move from compliant
// to due, the listing turns due and names the new rule version, and a new register CSV names it in its rule-set line. The
// rule is then put back (a further version), so later runs see the seeded requirement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, authPost, shows } from './helpers.mjs';
import { doubles, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const fill = (template, values) => template.replace(/{{\s*(\w+)\s*}}/g, (_, key) => String(values[key]));

/** The fixture rule's current version, as a signed-in account reads it. */
async function fixtureRule(page) {
  const response = await page.request.get(`${ORIGIN}/api/trpc/policy.rules`);
  assert.equal(response.status(), 200, 'policy.rules');
  const rule = (await response.json()).result.data.json.find(item => item.cycle === '2099' && item.formFactor === 'xr' && item.state === 'published');
  assert.ok(rule, 'the QA fixture rule (2099, Android XR) is published');
  return rule;
}

/** Sign up a fresh account and add one listing with an Android XR target at API 35. */
async function customer(browser, variant, errors, title) {
  const session = await openAs(browser, variant, { errors });
  const email = `j7-${variant.name}-${Date.now().toString(36)}@example.test`;
  const signedUp = await authPost(session.context, 'sign-up/email', { email, name: 'Robin Example', password: 'disposable-j7-only-123456' });
  assert.equal(signedUp.status(), 200, 'sign-up');
  const { page } = session;
  const p = say(variant, 'portfolio');
  const common = say(variant, 'common');
  await go(page, variant, '/dashboard');
  await page.getByRole('heading', { level: 1, name: p.title, exact: true }).waitFor();
  await page.getByRole('button', { name: p.actions.add, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#listing-title').fill(title);
  await dialog.locator('#listing-package').fill(`com.example.qa.policy${variant.name}${Date.now().toString(36)}`);
  await dialog.getByRole('button', { name: fill(p.form.removeFormFactor, { formFactor: common.formFactor.phone_tablet }), exact: true }).click();
  await dialog.getByRole('button', { name: fill(p.form.addNamedFormFactor, { formFactor: common.formFactor.xr }), exact: true }).click();
  await dialog.locator('#target-xr-targetSdk').fill('35');
  await dialog.getByRole('button', { name: p.form.add, exact: true }).click();
  await shows(page, p.form.toast.created);
  await dialog.waitFor({ state: 'hidden' });
  const href = await page.locator('main a[href^="/dashboard/listings/"]').filter({ hasText: title }).filter({ visible: true }).first().getAttribute('href');
  assert.ok(href, 'the listing is in the portfolio');
  return { session, listing: href.split('?')[0] };
}

/** The listing's Android XR target: its status and, when it has one, the rule line it names. */
async function xrStatus(page, variant, listing, status) {
  await go(page, variant, listing);
  const xr = page.locator('article[data-target="xr"]');
  await xr.locator(`[data-status="${status}"]`).waitFor();
  return xr;
}

/** Set the fixture rule's level for new uploads; the preview must count the move of at least one target. */
async function changeRule(level, { from, to }) {
  const { preview, applied } = await doubles(`/policy-rules/xr?level=${level}`, { method: 'POST' });
  assert.equal(applied, 1, 'one rule changed');
  const move = preview.transitions.find(item => item.from === from && item.to === to);
  assert.ok(move?.count >= 1, `the preview counts the targets that go from ${from} to ${to}`);
}

export async function journey({ browser, errors, dir, variant }) {
  const common = say(variant, 'common');
  const p = say(variant, 'portfolio');
  const title = `QA Policy XR ${variant.name}`;
  const { session: account, listing } = await customer(browser, variant, errors, title);
  try {
    const { page } = account;
    const before = await fixtureRule(page);
    const ruleLine = version => fill(common.deadline.rule, { cycle: '2099', version });
    // API 35 meets 2099 (35 / 34): compliant.
    await xrStatus(page, variant, listing, 'compliant');
    await shot(page, dir, 7, variant, '0-listing-before');

    // The change: new uploads need API 36. The preview counts this account's target moving from compliant to due.
    await changeRule(before.newUpdateMinApi + 1, { from: 'compliant', to: 'due' });
    const raised = await fixtureRule(page);
    assert.equal(raised.version, before.version + 1, 'the edit is a new version');
    assert.equal(raised.newUpdateMinApi, before.newUpdateMinApi + 1);
    assert.notEqual(raised.policyRuleId, before.policyRuleId, 'the old version stays as it was');

    // Recomputed: the listing is due under the new version, and says so.
    const xr = await xrStatus(page, variant, listing, 'due');
    await xr.locator('[data-governing-date]').filter({ hasText: ruleLine(raised.version) }).waitFor();
    await layoutHolds(page, variant, 'listing after the rule change');
    await shot(page, dir, 7, variant, '1-listing-after');

    // A new register export names the rule version in its rule-set line and lists the now-due target.
    await go(page, variant, '/dashboard');
    await page.getByRole('heading', { level: 1, name: p.title, exact: true }).waitFor();
    await page.getByRole('button', { name: p.actions.export, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: p.register.title, exact: true }).waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('[data-guide="register.submit"]').click()]);
    const csv = readFileSync(await download.path(), 'utf8').replace(/^﻿/, '');
    const [head] = csv.split('\r\n\r\n');
    const ruleSet = head.split('\r\n').find(text => text.includes('2099'));
    assert.ok(ruleSet, 'the CSV header names the 2099 cycle');
    assert.match(ruleSet, new RegExp(`\\bv${raised.version}\\b`), 'the CSV header names the new rule version');
    assert.ok(csv.includes(title), 'the due listing is a row of the register');
    await dialog.waitFor({ state: 'hidden' });

    // Put the requirement back (a further version); the listing is compliant again.
    await changeRule(before.newUpdateMinApi, { from: 'due', to: 'compliant' });
    const restored = await fixtureRule(page);
    assert.equal(restored.version, raised.version + 1);
    assert.equal(restored.newUpdateMinApi, before.newUpdateMinApi);
    await xrStatus(page, variant, listing, 'compliant');
  } finally {
    await account.close();
  }
}
