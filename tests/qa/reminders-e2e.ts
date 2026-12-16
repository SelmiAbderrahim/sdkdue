// Reminders end to end on the disposable `sdkdue-qa-reminders` stack (`make qa-reminders`).
//
// Mounted as apps/server/qa-reminders.ts in a server image built from the working tree. It seeds one Portfolio
// account on an empty database and runs the real `deadline-reminders` job (`runDeadlineReminders`: planner, claims,
// grouping, message builders, reminder_log) on three simulated days with a fake clock. Every message goes to the QA
// sinks (tests/qa/sinks.mjs) over the stack's internal network; webhook channels get the real signed request body.
// Nothing leaves the host: the network is internal and no mail key, webhook or chat token exists here.
//
// Checks: each destination receives exactly three grouped messages before and on the date (stages 30, 7 and 0); a
// process killed in the middle of a send, then restarted, sends nothing twice; two runners at once send once; nothing
// the day after the date; then, while a listing stays overdue, one message every 7 days after the date (stages -7,
// -14, -21), with two runners at once and a listing fixed in between dropping out.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { accountPreference, channelEmailRecipient, closeDb, db, listingTarget, notificationChannel, ownerEmail, playListing, policyRule, reminderLog, reminderPlan, user } from '@sdkdue/db';
import { and, eq, inArray } from 'drizzle-orm';
import { sealConfig } from './src/services/channels/config';
import { type ChannelMessage, webhookRequest } from './src/services/channels/send';
import { runDeadlineReminders, type Destination } from './src/services/reminders/run';

const SINK = process.env.SINK_URL!;
const SECRET = 'qa-reminders-signing-secret';
const USER = 'qa-reminders-user';
const LEASE_MS = 30 * 60_000;
// 09:15 in Europe/Berlin (UTC+1 in winter) on the stage days of a rule effective on 2027-03-01.
const DAYS = {
	stage30: '2027-01-30T08:15:00Z',
	stage7: '2027-02-22T08:15:00Z',
	stage0: '2027-03-01T08:15:00Z',
	after: '2027-03-02T08:15:00Z',
	after7: '2027-03-08T08:15:00Z',
	after10: '2027-03-11T08:15:00Z',
	after14: '2027-03-15T08:15:00Z',
	after21: '2027-03-22T08:15:00Z',
};

assert.equal(process.env.QA_ISOLATED, 'true');
assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'postgres');
assert.ok(SINK?.startsWith('http://sinks:'));
assert.ok(!process.env.RESEND_API_KEY, 'RESEND_API_KEY must not be set on the QA stack');

const label = (destination: Destination) => (destination.kind === 'channel' ? `channel.${destination.channel.type}` : destination.kind === 'owner' ? `owner.${destination.address}` : 'account');

async function post(path: string, body: string, headers: Record<string, string> = {}) {
	const response = await fetch(`${SINK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
	assert.equal(response.status, 204);
}

/** Every destination's message goes to the sink; `hold` names destinations whose request is never answered. */
const sinkSend = (hold: ReadonlySet<string> = new Set()) => async (destination: Destination, message: ChannelMessage) => {
	const name = label(destination);
	const path = `/${hold.has(name) ? 'hold' : 'deliver'}/${name}`;
	if (destination.kind === 'channel' && destination.channel.type === 'webhook') {
		const request = webhookRequest(message, SECRET);
		await post(path, request.body, request.headers);
	} else {
		await post(path, JSON.stringify({ subject: message.subject, text: message.text, html: message.html, link: message.link, payload: message.payload }));
	}
	return { status: 'sent' as const };
};

const run = (at: string, send = sinkSend()) => runDeadlineReminders(new AbortController().signal, { now: () => new Date(at), send, leaseMs: LEASE_MS, batchSize: 50 });
const later = (at: string, minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();

interface SinkLog {
	received: { destination: string; headers: { event: string | null; signature: string | null }; body: any }[];
	held: { destination: string; closed?: boolean }[];
}
const sinkLog = async (): Promise<SinkLog> => (await fetch(`${SINK}/log`)).json() as Promise<SinkLog>;

async function seed() {
	await db.delete(policyRule);
	await db.insert(policyRule).values({ cycle: '2026', formFactor: 'phone_tablet', newUpdateMinApi: 35, existingMinApi: 34, effectiveDate: '2027-03-01', extensionUntil: '2027-11-01', state: 'published', sourceUrl: 'https://example.test/policy', checkedAt: '2027-01-15' });
	await db.insert(user).values({ id: USER, name: 'Studio Nord', email: 'reminders@example.test', emailVerified: true, timezone: 'Europe/Berlin' });
	await db.insert(accountPreference).values({ userId: USER, locale: 'en' });
	await db.insert(reminderPlan).values({ userId: USER, stagesDays: [30, 7], enabled: true, includeOwnerEmail: true, overdueEveryDays: 7 });
	const listings = [
		{ title: 'Field App', clientName: 'Acme', targetSdk: 33, ownerEmail: 'lena@example.test' },
		{ title: 'Map App', clientName: 'Acme', targetSdk: 33, ownerEmail: null },
		{ title: 'Shop App', clientName: 'Beta', targetSdk: 34, ownerEmail: null },
		{ title: 'Fine App', clientName: 'Acme', targetSdk: 35, ownerEmail: null }, // compliant: never in a message
	];
	for (const listing of listings) {
		const [row] = await db
			.insert(playListing)
			.values({ userId: USER, packageName: `com.example.${listing.title.toLowerCase().replace(' ', '')}`, title: listing.title, clientName: listing.clientName, ownerName: listing.ownerEmail ? 'Lena' : null, ownerEmail: listing.ownerEmail })
			.returning();
		await db.insert(listingTarget).values({ userId: USER, listingId: row!.listingId, formFactor: 'phone_tablet', targetSdk: listing.targetSdk });
	}
	await db.insert(notificationChannel).values([
		{ userId: USER, type: 'slack', name: 'Release room', config: sealConfig({ webhookUrl: 'https://hooks.slack.com/services/T000/B000/qa' }) },
		// Every chat type receives the grouped reminder, not only Slack.
		{ userId: USER, type: 'discord', name: 'Release Discord', config: sealConfig({ webhookUrl: 'https://discord.com/api/webhooks/1/qa' }) },
		{ userId: USER, type: 'telegram', name: 'Release Telegram', config: sealConfig({ botToken: '100:qa-disposable', chatId: '1' }) },
		{ userId: USER, type: 'webhook', name: 'Ops webhook', config: sealConfig({ url: 'https://hooks.example.test/in', signingSecret: SECRET }) },
	]);
	const [email] = await db.insert(notificationChannel).values({ userId: USER, type: 'email', name: 'Team mail', config: sealConfig({}) }).returning();
	await db.insert(channelEmailRecipient).values({ channelId: email!.channelId, userId: USER, email: 'ops@example.test', confirmedAt: new Date().toISOString() });
	await db.insert(ownerEmail).values({ userId: USER, email: 'lena@example.test', confirmedAt: new Date().toISOString() });
}

/** The job in its own process, killed while the webhook send is in flight. */
async function crashMidRun(at: string) {
	const child = spawn('node_modules/.bin/tsx', ['qa-reminders.ts', 'child', at], { cwd: '/app/apps/server', stdio: 'inherit', detached: true });
	const exited = new Promise<void>((done) => child.once('exit', () => done()));
	const deadline = Date.now() + 60_000;
	while (!(await sinkLog()).held.some((entry) => entry.destination === 'channel.webhook')) {
		assert.ok(Date.now() < deadline, 'the child never reached the webhook send');
		await new Promise((done) => setTimeout(done, 200));
	}
	process.kill(-child.pid!, 'SIGKILL');
	await exited;
}

async function main() {
	await seed();
	const counts = async () => {
		const log = await sinkLog();
		return Object.fromEntries([...new Set(log.received.map((entry) => entry.destination))].sort().map((name) => [name, log.received.filter((entry) => entry.destination === name).length]));
	};

	// Day 1: stage 30. A second run on the same day sends nothing.
	await run(DAYS.stage30);
	await run(later(DAYS.stage30, 15));
	const destinations = ['account', 'channel.discord', 'channel.email', 'channel.slack', 'channel.telegram', 'channel.webhook', 'owner.lena@example.test'];
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 1])));

	// Day 2: stage 7. The process dies during the webhook send; a restart inside the lease sends nothing twice and
	// leaves the claimed webhook alone; once the lease has run out the webhook message goes once.
	await crashMidRun(DAYS.stage7);
	const afterCrash = await counts();
	await run(later(DAYS.stage7, 5));
	const restarted = await counts();
	for (const name of destinations) assert.ok(restarted[name]! <= 2, `${name} sent twice after the restart`);
	assert.equal(restarted['channel.webhook'], 1, 'the claimed webhook send is not repeated inside its lease');
	await run(later(DAYS.stage7, LEASE_MS / 60_000 + 5));
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 2])));

	// Day 3: day 0, with two runners at once.
	await Promise.all([run(DAYS.stage0), run(DAYS.stage0)]);
	// The day after: overdue, but the first after-date stage is 7 days after the date.
	await run(DAYS.after);
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 3])));

	// After the date: Field App and Map App stay overdue (Shop App is update blocked: nothing after the date).
	await Promise.all([run(DAYS.after7), run(DAYS.after7)]);
	await run(DAYS.after10);
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 4])));
	await run(DAYS.after14);
	await run(later(DAYS.after14, 30));
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 5])));
	// Map App is fixed: the next after-date message names Field App only.
	await db.update(listingTarget).set({ targetSdk: 35 }).where(and(eq(listingTarget.userId, USER), inArray(listingTarget.listingId, db.select({ id: playListing.listingId }).from(playListing).where(and(eq(playListing.userId, USER), eq(playListing.title, 'Map App'))))));
	await run(DAYS.after21);
	assert.deepEqual(await counts(), Object.fromEntries(destinations.map((name) => [name, 6])));

	// Every message is grouped by client, most urgent first, names the rule version and the stage.
	const log = await sinkLog();
	for (const name of destinations) {
		const messages = log.received.filter((entry) => entry.destination === name);
		const stages = messages.map((entry) => {
			const data = name === 'channel.webhook' ? entry.body : entry.body.payload.data;
			const groups = data.groups as { client: string; listings: { title: string; stageDays: number; rule: { cycle: string; version: number } }[] }[];
			const stage = groups[0]!.listings[0]!.stageDays;
			const titles = groups.map((group) => [group.client, group.listings.map((item) => item.title)]);
			if (name.startsWith('owner.')) assert.deepEqual(titles, [['Acme', ['Field App']]]);
			else if (stage >= 0) assert.deepEqual(titles, [['Acme', ['Field App', 'Map App']], ['Beta', ['Shop App']]]);
			else if (stage > -21) assert.deepEqual(titles, [['Acme', ['Field App', 'Map App']]]);
			else assert.deepEqual(titles, [['Acme', ['Field App']]]);
			if (stage < 0) assert.ok(groups.every((group) => group.listings.every((item) => (item as { kind?: string }).kind === 'overdue' && item.stageDays === stage)));
			assert.ok(groups.every((group) => group.listings.every((item) => item.rule.cycle === '2026' && item.rule.version === 1)));
			return groups[0]!.listings[0]!.stageDays;
		});
		assert.deepEqual(stages, [30, 7, 0, -7, -14, -21], `${name} stages`);
		if (name === 'channel.webhook') {
			for (const entry of messages) {
				assert.equal(entry.body.version, 1);
				assert.equal(entry.body.event, 'reminder.stages');
				assert.equal(entry.headers.event, 'reminder.stages');
				assert.equal(entry.headers.signature, `sha256=${createHmac('sha256', SECRET).update(JSON.stringify(entry.body)).digest('hex')}`);
			}
		} else {
			for (const entry of messages) {
				assert.match(entry.body.text, /SDKDue is not affiliated with, endorsed by or sponsored by Google\./);
				assert.doesNotMatch(entry.body.text, /Fine App/);
				assert.doesNotMatch(entry.body.html, /https?:\/\/[^/"]*:\d+|https?:\/\/\d+\.\d+\.\d+\.\d+/);
				if (entry.body.payload.data.groups[0].listings[0].stageDays < 0) assert.match(entry.body.text, /still overdue/);
				if (name.startsWith('owner.')) assert.match(entry.body.text, /\/api\/owners\/stop\?o=/);
				else assert.match(entry.body.text, /\/dashboard\/settings\/reminders/);
			}
		}
	}

	const rows = await db.select().from(reminderLog).where(eq(reminderLog.userId, USER));
	const logged = destinations.filter((name) => !name.startsWith('owner.')).length; // the owner copy shares the account's row
	assert.equal(rows.length, logged * 3 * 3 + logged * 2 * 2 + logged, 'one log row per destination, listing and stage; no skipped rows after the date');
	assert.ok(rows.every((row) => row.status === 'sent'));
	assert.equal(rows.filter((row) => row.ownerStatus === 'sent').length, 6, 'the owner copy is recorded once per stage');
	const webhookRow = rows.filter((row) => row.stageDays === 7 && row.attempts === 2);
	assert.ok(webhookRow.length >= 1, 'the crashed send was retried on its own row');
	console.log(JSON.stringify({ result: 'ok', afterCrash, restarted, final: await counts(), logRows: rows.length, held: log.held.length }));
}

if (process.argv[2] === 'child') {
	await run(process.argv[3]!, sinkSend(new Set(['channel.webhook'])));
	await closeDb();
} else {
	try {
		await main();
	} finally {
		await closeDb();
	}
}
