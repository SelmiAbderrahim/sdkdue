// Fixture accounts of the disposable QA stack (mounted as apps/server/qa-seed.ts, run once before the server starts).
import assert from 'node:assert/strict';
import { apiKey, calendarDate, closeDb, db, developerAccount, notificationChannel, playListing, policyRule, user, verification } from '@sdkdue/db';
import { eq } from 'drizzle-orm';
import { auth } from './src/auth/auth';
import { ACCOUNT_CAPS } from './src/lib/account-caps';
import { sealConfig } from './src/services/channels/config';
import { seedDemoPortfolio } from './src/services/listings/demo-portfolio';
import { ensurePolicyRules } from './src/services/policy/policy-seed';

assert.equal(process.env.QA_ISOLATED, 'true');
const target = new URL(process.env.DATABASE_URL!);
assert.equal(target.hostname, 'postgres');
assert.equal(target.pathname, '/sdkdue_qa_test');
assert.ok(process.env.QA_PASSWORD);

async function account(email: string, name: string, extra: { role?: 'superadmin'; emailVerified?: boolean } = {}) {
	const { user: created } = await auth.api.signUpEmail({ body: { email, name, password: process.env.QA_PASSWORD! } });
	await db.update(user).set({ emailVerified: true, ...extra }).where(eq(user.id, created.id));
	return created.id;
}

/** An account with the demo portfolio (six listings). */
async function demoAccount(email: string, name: string) {
	const id = await account(email, name);
	await seedDemoPortfolio({ userId: id, type: 'user', label: email });
	return id;
}

if (!(await db.query.user.findFirst({ where: eq(user.email, 'other@example.test') }))) {
	await ensurePolicyRules(db);
	// Empty accounts; the shell suite adds and removes the second one's channels and keys.
	await account('other@example.test', 'Alex Example');
	await account('writer@example.test', 'Sam Example');
	// The demo portfolio and one channel, never written by a suite: layout and accessibility checks.
	const viewer = await demoAccount('viewer@example.test', 'Alex Example');
	await db.insert(notificationChannel).values({
		channelId: 'qa-viewer-webhook',
		userId: viewer,
		type: 'webhook',
		name: 'Release alerts webhook with a long name for narrow screens',
		config: sealConfig({ url: 'https://93.184.216.34/sdkdue-qa', signingSecret: '0'.repeat(64) }),
	});
	// No date Google has published lies ahead, so this isolated database also gets a
	// fixture rule that makes one Android XR target "due"; it never leaves QA.
	await db.insert(policyRule).values({
		policyRuleId: 'qa-fixture-rule',
		cycle: '2099',
		formFactor: 'xr',
		newUpdateMinApi: 35,
		existingMinApi: 34,
		effectiveDate: calendarDate(Date.now() + 45 * 86_400_000, 'UTC'),
		state: 'published',
		sourceUrl: 'https://example.com/qa-fixture',
		checkedAt: calendarDate(Date.now(), 'UTC'),
		note: 'QA fixture, not a Google rule.',
	});
	// The guide runs (`make guide-shots`, `make guide-check`, `make qa-guide`): accounts of their own, so a walk or a guide
	// that writes never changes what another one pictures or counts.
	for (const lng of ['en', 'ar', 'fr', 'de', 'es']) {
		// Empty portfolios: the first listing, and the CSV import, picture the same state in every language.
		await account(`guide-first-${lng}@example.test`, 'Alex Example');
		await account(`guide-import-${lng}@example.test`, 'Alex Example');
	}
	// The live guide matrix (tests/qa/guide-matrix.mjs): one account with the demo portfolio per run.
	for (const run of ['en-1440', 'en-1094', 'en-390', 'ar-1440', 'ar-1094', 'ar-390', 'fr-1440', 'de-1440', 'es-1440', 'later']) {
		await demoAccount(`guide-m-${run}@example.test`, 'Alex Example');
	}
	// Journey suites (tests/qa/journey-*.mjs, `make qa-journeys`): one account per journey and run, so a journey that
	// writes never changes what another one counts. `j<n>-<variant>@example.test`; the variant is the language/theme run.
	for (const variant of ['en', 'ar']) {
		// 2: one listing below the account's cap, so the next one fits and the one after it is refused. Most are archived:
		// archived listings count too. One account per language and run (the journey fills its own).
		for (const name of [`j2-${variant}`, `j2-cross-${variant}`]) {
			const full = await demoAccount(`${name}@example.test`, 'Alex Example');
			const rest = ACCOUNT_CAPS.listings.max - 1 - (await db.$count(playListing, eq(playListing.userId, full)));
			await db.insert(playListing).values(
				Array.from({ length: rest }, (_, index) => ({ userId: full, packageName: `com.qa.archived.app${index + 1}`, title: `Archived app ${index + 1}`, archivedAt: new Date().toISOString() })),
			);
		}
		// 4 and 6 start empty; 5 and 8 hold the demo portfolio.
		for (const n of [4, 6]) await account(`j${n}-${variant}@example.test`, 'Sam Example');
		for (const n of [5, 8]) await demoAccount(`j${n}-${variant}@example.test`, 'Sam Example');
	}
	// The dashboard QA suite (tests/qa/dashboard-qa.mjs, `make qa-dashboard`). `dash-empty` (no listings) and `dash-full`
	// (demo portfolio) are only read; every write has an account of its own, and sign-out and deletion each end the
	// session of an account nothing else uses.
	await account('dash-empty@example.test', 'Alex Example');
	await demoAccount('dash-full@example.test', 'Sam Example');
	// Empty: the guide from the checklist, the import error, a first listing, hiding the checklist.
	for (const size of ['1094', '375']) await account(`dash-guide-${size}@example.test`, 'Alex Example');
	await account('dash-act-empty@example.test', 'Alex Example');
	await demoAccount('dash-act-full@example.test', 'Sam Example');
	await account('dash-unverified@example.test', 'Alex Example', { emailVerified: false });
	await account('dash-signout@example.test', 'Alex Example');
	await account('dash-delete@example.test', 'Alex Example');
	// A role that earlier versions gave to operators: the account is an ordinary one.
	await account('dash-old-role@example.test', 'Alex Example', { role: 'superadmin' });
	// Part `audit`: one account with the demo portfolio per language and theme (archive, Undo and restore write).
	for (const locale of ['en', 'ar']) for (const theme of ['light', 'dark']) await demoAccount(`dash-audit-${locale}-${theme}@example.test`, 'Sam Example');
	// Parts `bugs` and `dialogs` (tests/qa/dashboard-bugs.mjs): an account per language for the checks that write, and one
	// that is only read by the dialog sweep. Each holds a developer account whose stored ID breaks the rule (the
	// services refuse such an ID, so the row is written here) and the sweep one key that opens nothing and one channel.
	for (const name of ['bugs-en', 'bugs-ar', 'dialogs']) {
		const id = await demoAccount(`dash-${name}@example.test`, 'Sam Example');
		await db.insert(developerAccount).values({ userId: id, label: 'Old studio', playDeveloperId: 'abc!!' });
		if (name === 'dialogs') {
			await db.insert(apiKey).values({ userId: id, name: 'QA sweep key', keyPrefix: 'sdk_qa00', hashedKey: 'not-a-hash-of-any-key' });
			await db.insert(notificationChannel).values({ userId: id, type: 'webhook', name: 'QA sweep channel', config: sealConfig({ url: 'https://93.184.216.34/sdkdue-qa', signingSecret: '0'.repeat(64) }) });
		}
	}
	// No mail leaves the stack: the reset link is seeded instead (RESET_TOKEN in helpers.mjs).
	const reset = await account('reset@example.test', 'QA reset');
	await db.insert(verification).values({ id: 'qa-reset', identifier: 'reset-password:qa-reset-token', value: reset, expiresAt: new Date(Date.now() + 86_400_000) });
}

await closeDb();
