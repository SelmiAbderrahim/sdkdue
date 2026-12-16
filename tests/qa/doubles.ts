// Provider doubles and a test clock for the journey suites (`make qa-journeys`), loaded in the server process of the
// disposable `sdkdue-qa-journeys` stack only (mounted as apps/server/qa-doubles.ts; tests/qa/server-journeys.ts loads it
// before the real server). Nothing here is part of the application image.
//
// - Mail: every request to the Resend API is answered here and recorded (GET /mail). No mail leaves the host.
// - Reminders: POST /reminders/run?at=<ISO> runs the real reminder job once with that time as "now". Email destinations
//   go through the real send path (into the mail double); chat and webhook channels are recorded (GET /reminders/sent)
//   because the stack's internal network cannot reach a public address the strict egress policy would accept.
// - Policy rules: POST /policy-rules/xr?level=<API level> applies the rules in force with that one value changed, through
//   the code behind `make policy-rules-check` and `make policy-rules-apply`, and answers the preview and the new version.
//
// The control port listens on the stack's internal network only (the network is `internal: true`).
import assert from 'node:assert/strict';
import http from 'node:http';
import * as schema from '@sdkdue/db';
import { count, eq, sql } from 'drizzle-orm';
import { applyPolicyRules, parsePolicyRules, planPolicyRules } from './src/services/policy/policy-file';
import { previewPolicyChanges } from './src/services/policy/policy-preview';
import { currentRules } from './src/services/policy/policy-service';
import { defaultReminderDeps, runDeadlineReminders } from './src/services/reminders/run';

assert.equal(process.env.QA_ISOLATED, 'true', 'doubles load only on the isolated QA stack');
assert.equal(process.env.QA_DOUBLES, 'true', 'doubles load only when the journeys stack asks for them');
assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'postgres');

const CONTROL_PORT = Number(process.env.QA_DOUBLES_PORT ?? 4790);
const CONTROL_ORIGIN = process.env.QA_DOUBLES_ORIGIN ?? `http://server:${CONTROL_PORT}`;

interface Mail { to: string[]; subject: string; text: string | null; html: string | null; at: string }
interface Sent { destination: string; channelType: string | null; subject: string; text: string; payload: unknown; at: string }

const mails: Mail[] = [];
const sent: Sent[] = [];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
	if (url.hostname === 'api.resend.com') {
		const body = JSON.parse(String(init?.body ?? '{}'));
		mails.push({ to: [body.to].flat(), subject: body.subject, text: body.text ?? null, html: body.html ?? null, at: new Date().toISOString() });
		return json(200, { id: `email_qa_${mails.length}` });
	}
	return realFetch(input, init);
}) as typeof fetch;

/** The 2099 Android XR fixture rule (tests/qa/seed.ts) with another level for new uploads; the other rules as they are. */
async function changeFixtureRule(level: number) {
	const current = await currentRules();
	const file = parsePolicyRules(
		JSON.stringify(
			current.map(({ cycle, formFactor, state, newUpdateMinApi, existingMinApi, effectiveDate, extensionUntil, sourceUrl, checkedAt, note }) => ({
				cycle, formFactor, state, existingMinApi, effectiveDate, extensionUntil, sourceUrl, checkedAt, note,
				newUpdateMinApi: cycle === '2099' && formFactor === 'xr' ? level : newUpdateMinApi,
			})),
		),
	);
	const changes = planPolicyRules(current, file);
	const preview = await previewPolicyChanges(current, changes);
	const applied = await applyPolicyRules(file);
	return { preview, applied: applied.length };
}

/**
 * Rows per user-scoped table (every table with a `userId` column) for one account, by `userId` or `email`: the account
 * deletion journey proves every row is gone and another account's rows are untouched. Counts only.
 */
async function rows(params: URLSearchParams) {
	let userId = params.get('userId');
	const email = params.get('email');
	if (!userId && email) {
		const [found] = await schema.db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email));
		userId = found?.id ?? null;
	}
	assert.ok(userId, 'userId or a known email');
	const tables: Record<string, number> = {};
	const [own] = await schema.db.select({ n: count() }).from(schema.user).where(eq(schema.user.id, userId));
	tables.user = own!.n;
	// Every table with a "userId" column, read from the catalogue (the schema module also exports relations and values).
	const owned = await schema.db.execute<{ table_name: string }>(
		sql`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'userId' order by table_name`,
	);
	for (const { table_name: name } of owned) {
		const [row] = await schema.db.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(name)} where ${sql.identifier('userId')} = ${userId}`);
		tables[name] = row!.n;
	}
	return { userId, tables };
}

const control = http.createServer(async (req, res) => {
	try {
		const url = new URL(req.url ?? '/', CONTROL_ORIGIN);
		const reply = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
		if (req.method === 'GET' && url.pathname === '/health') return void res.writeHead(204).end();
		if (req.method === 'GET' && url.pathname === '/mail') return reply(200, mails);
		if (req.method === 'GET' && url.pathname === '/reminders/sent') return reply(200, sent);
		if (req.method === 'GET' && url.pathname === '/rows') return reply(200, await rows(url.searchParams));
		if (req.method === 'POST' && url.pathname === '/policy-rules/xr') {
			const level = Number(url.searchParams.get('level'));
			assert.ok(Number.isInteger(level) && level > 0, 'level=<API level>');
			return reply(200, await changeFixtureRule(level));
		}
		if (req.method === 'POST' && url.pathname === '/reminders/run') {
			const at = url.searchParams.get('at');
			assert.ok(at && !Number.isNaN(Date.parse(at)), 'at=<ISO time>');
			await runDeadlineReminders(new AbortController().signal, {
				...defaultReminderDeps,
				now: () => new Date(at),
				send: async (destination, message) => {
					if (destination.kind === 'channel' && destination.channel.type !== 'email') {
						sent.push({ destination: `channel.${destination.channel.type}`, channelType: destination.channel.type, subject: message.subject, text: message.text, payload: message.payload ?? null, at });
						return { status: 'sent' as const };
					}
					return defaultReminderDeps.send(destination, message);
				},
			});
			return reply(200, { ok: true });
		}
		return reply(404, { error: 'not found' });
	} catch (error) {
		res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: String((error as Error)?.message ?? error), stack: String((error as Error)?.stack ?? '').split('\n').slice(0, 6).join(' | ') }));
	}
});
control.listen(CONTROL_PORT, '0.0.0.0', () => console.log(`[qa-doubles] control on :${CONTROL_PORT}`));
