/**
 * The one place recurring server work is scheduled (see
 * `docs/backend.md`). Every job gets:
 *
 * - single flight: a tick that finds the previous run still going is skipped
 *   and counted as an overrun, never stacked;
 * - a deadline: the run's AbortSignal fires at `deadlineMs`; a run that still
 *   has not settled at twice the deadline is abandoned (its late result is
 *   ignored) so one hung peer can never stop the job for good;
 * - error isolation: a throw or rejection is counted and logged as one line of
 *   safe metadata (job name, error name/code), never the message;
 * - `unref()`ed timers, cancellation on shutdown and on leadership loss, and
 *   identity-checked re-registration (a replaced job's timer never fires);
 * - health: last start/finish/duration, running since, overruns, timeouts,
 *   consecutive failures and missed cadence, plus a watchdog that logs one
 *   structured line when a run exceeds its deadline or a tick is missed.
 *
 * Wall-clock schedules are UTC. Periods are aligned to the epoch, so
 * `everyMs: 5_000` fires at :00, :05, … like the `*\/5 * * * * *` cron it replaces.
 */

export type JobSchedule =
	| { everyMs: number }
	| { dailyUtc: { hour: number; minute: number } }
	| { monthlyUtc: { date: number; hour: number; minute: number } };

export interface JobDefinition {
	name: string;
	schedule: JobSchedule;
	/** Abort signal fires after this long; abandoned at twice this. */
	deadlineMs: number;
	/** Cancelled by `cancelLeaderJobs()` when this process loses scheduler leadership. */
	leaderOnly?: boolean;
	/** Run once immediately on registration (restart must not postpone work). */
	runOnStart?: boolean;
	run: (signal: AbortSignal) => Promise<unknown> | unknown;
}

export interface JobHealth {
	name: string;
	schedule: string;
	leaderOnly: boolean;
	deadlineMs: number;
	running: boolean;
	runningSince: string | null;
	lastStartedAt: string | null;
	lastFinishedAt: string | null;
	lastDurationMs: number | null;
	lastOutcome: "ok" | "failed" | "timeout" | "abandoned" | null;
	nextRunAt: string | null;
	runs: number;
	overruns: number;
	timeouts: number;
	abandoned: number;
	failures: number;
	consecutiveFailures: number;
	missedTicks: number;
}

type Logger = Pick<Console, "info" | "warn" | "error">;

interface JobState {
	definition: JobDefinition;
	token: symbol;
	timer: ReturnType<typeof setTimeout> | undefined;
	nextRunAt: number | null;
	controller: AbortController | null;
	runToken: symbol | null;
	running: Promise<void> | null;
	runningSince: number | null;
	overrunReported: boolean;
	health: Omit<JobHealth, "name" | "schedule" | "leaderOnly" | "deadlineMs" | "running" | "runningSince" | "nextRunAt">;
}

const MAX_TIMER_MS = 6 * 60 * 60 * 1000; // re-arm long waits; setTimeout caps at 2^31-1 ms
const WATCHDOG_MS = 15_000;
const jobs = new Map<string, JobState>();
let logger: Logger = console;
let watchdog: ReturnType<typeof setInterval> | undefined;
let now = () => Date.now();

/** Tests only: replace the clock source and logger. */
export function configureJobRunnerForTests(options: { clock?: () => number; log?: Logger }): void {
	if (options.clock) now = options.clock;
	if (options.log) logger = options.log;
}

export function describeSchedule(schedule: JobSchedule): string {
	if ("everyMs" in schedule) return `every ${schedule.everyMs} ms`;
	const pad = (value: number) => String(value).padStart(2, "0");
	if ("dailyUtc" in schedule) return `daily ${pad(schedule.dailyUtc.hour)}:${pad(schedule.dailyUtc.minute)} UTC`;
	return `monthly day ${schedule.monthlyUtc.date} ${pad(schedule.monthlyUtc.hour)}:${pad(schedule.monthlyUtc.minute)} UTC`;
}

/** Next fire time strictly after `from` (epoch ms). */
export function nextFireAt(schedule: JobSchedule, from: number): number {
	if ("everyMs" in schedule) return (Math.floor(from / schedule.everyMs) + 1) * schedule.everyMs;
	const date = new Date(from);
	if ("dailyUtc" in schedule) {
		const { hour, minute } = schedule.dailyUtc;
		let at = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, minute);
		if (at <= from) at = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, hour, minute);
		return at;
	}
	const { date: day, hour, minute } = schedule.monthlyUtc;
	let at = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), day, hour, minute);
	if (at <= from) at = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, day, hour, minute);
	return at;
}

function errorMeta(error: unknown): { error: string; code?: string } {
	const name = error instanceof Error ? error.name : typeof error;
	const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code).slice(0, 40) : undefined;
	return code ? { error: name, code } : { error: name };
}

function arm(state: JobState): void {
	if (jobs.get(state.definition.name) !== state) return;
	const at = nextFireAt(state.definition.schedule, now());
	state.nextRunAt = at;
	const wait = Math.max(0, Math.min(at - now(), MAX_TIMER_MS));
	const token = state.token;
	state.timer = setTimeout(() => {
		state.timer = undefined;
		if (jobs.get(state.definition.name) !== state || state.token !== token) return;
		if (now() + 5 < at) { arm(state); return; } // long wait re-armed in chunks
		tick(state);
		arm(state);
	}, wait);
	state.timer.unref();
}

function tick(state: JobState): void {
	if (state.running) {
		state.health.overruns += 1;
		return;
	}
	void start(state);
}

function start(state: JobState): Promise<void> {
	const { definition } = state;
	const runToken = Symbol(definition.name);
	const controller = new AbortController();
	const startedAt = now();
	state.runToken = runToken;
	state.controller = controller;
	state.runningSince = startedAt;
	state.overrunReported = false;
	state.health.runs += 1;
	state.health.lastStartedAt = new Date(startedAt).toISOString();
	let timedOut = false;
	const deadline = setTimeout(() => {
		timedOut = true;
		controller.abort(Object.assign(new Error(`Job ${definition.name} exceeded its deadline`), { name: "JobDeadlineError", code: "ETIMEDOUT" }));
	}, definition.deadlineMs);
	deadline.unref();
	const abandon = setTimeout(() => {
		if (state.runToken !== runToken) return;
		state.health.abandoned += 1;
		state.health.lastOutcome = "abandoned";
		logger.error(JSON.stringify({ event: "job.abandoned", job: definition.name, runningMs: now() - startedAt }));
		finish(state, runToken);
	}, definition.deadlineMs * 2);
	abandon.unref();
	const settle = (outcome: "ok" | "failed", error?: unknown) => {
		clearTimeout(deadline);
		clearTimeout(abandon);
		if (state.runToken !== runToken) return; // abandoned or replaced: late result ignored
		const finishedAt = now();
		state.health.lastFinishedAt = new Date(finishedAt).toISOString();
		state.health.lastDurationMs = finishedAt - startedAt;
		if (outcome === "ok" && !timedOut) {
			state.health.lastOutcome = "ok";
			state.health.consecutiveFailures = 0;
		} else {
			state.health.failures += 1;
			state.health.consecutiveFailures += 1;
			state.health.lastOutcome = timedOut ? "timeout" : "failed";
			if (timedOut) state.health.timeouts += 1;
			logger.error(JSON.stringify({ event: timedOut ? "job.timeout" : "job.failed", job: definition.name, durationMs: finishedAt - startedAt, consecutiveFailures: state.health.consecutiveFailures, ...(error === undefined ? {} : errorMeta(error)) }));
		}
		finish(state, runToken);
	};
	const running = (async () => {
		try {
			await definition.run(controller.signal);
			settle("ok");
		} catch (error) {
			settle("failed", error);
		}
	})();
	// A run that settled synchronously (sync throw) has already released its claim.
	if (state.runToken === runToken) state.running = running;
	return running;
}

function finish(state: JobState, runToken: symbol): void {
	if (state.runToken !== runToken) return;
	state.runToken = null;
	state.controller = null;
	state.running = null;
	state.runningSince = null;
}

function startWatchdog(): void {
	if (watchdog) return;
	watchdog = setInterval(() => {
		const at = now();
		for (const state of jobs.values()) {
			const { definition } = state;
			if (state.runningSince !== null && at - state.runningSince > definition.deadlineMs && !state.overrunReported) {
				state.overrunReported = true;
				logger.warn(JSON.stringify({ event: "job.overrun", job: definition.name, runningMs: at - state.runningSince, deadlineMs: definition.deadlineMs }));
			}
			// A timer that did not fire (event-loop stall, clock jump) is a missed tick: re-arm.
			if (state.nextRunAt !== null && at - state.nextRunAt > Math.max(WATCHDOG_MS, definition.deadlineMs)) {
				state.health.missedTicks += 1;
				logger.warn(JSON.stringify({ event: "job.missed", job: definition.name, lateMs: at - state.nextRunAt }));
				if (state.timer) clearTimeout(state.timer);
				state.timer = undefined;
				tick(state);
				arm(state);
			}
		}
	}, WATCHDOG_MS);
	watchdog.unref();
}

/**
 * Register (or replace) a recurring job. Replacing cancels the previous timer
 * before arming the new one; a run already in flight finishes but cannot
 * overlap the replacement's first tick.
 */
export function registerJob(definition: JobDefinition): void {
	if (!(definition.deadlineMs > 0)) throw new Error(`Job ${definition.name} needs a positive deadline`);
	if ("everyMs" in definition.schedule && !(definition.schedule.everyMs >= 1000)) throw new Error(`Job ${definition.name} period must be at least 1 s`);
	let state = jobs.get(definition.name);
	if (state) {
		// Same state object: a run in flight keeps its single-flight claim and health.
		if (state.timer) clearTimeout(state.timer);
		state.timer = undefined;
		state.definition = definition;
		state.token = Symbol(definition.name);
	} else {
		state = {
			definition, token: Symbol(definition.name), timer: undefined, nextRunAt: null,
			controller: null, runToken: null, running: null, runningSince: null, overrunReported: false,
			health: { lastStartedAt: null, lastFinishedAt: null, lastDurationMs: null, lastOutcome: null, runs: 0, overruns: 0, timeouts: 0, abandoned: 0, failures: 0, consecutiveFailures: 0, missedTicks: 0 },
		};
		jobs.set(definition.name, state);
	}
	startWatchdog();
	if (definition.runOnStart) tick(state);
	arm(state);
}

/** Cancel one job: no further ticks; an in-flight run is aborted. */
export function cancelJob(name: string): void {
	const state = jobs.get(name);
	if (!state) return;
	jobs.delete(name);
	if (state.timer) clearTimeout(state.timer);
	state.timer = undefined;
	state.nextRunAt = null;
	state.controller?.abort(Object.assign(new Error(`Job ${name} cancelled`), { name: "JobCancelledError" }));
}

/** Leadership lost: cancel every leader-only job. */
export function cancelLeaderJobs(): void {
	for (const state of [...jobs.values()]) if (state.definition.leaderOnly) cancelJob(state.definition.name);
}

/** Shutdown: cancel every job, abort in-flight runs and wait for them (bounded). */
export async function stopAllJobs(timeoutMs = 5000): Promise<void> {
	const running = [...jobs.values()].map(state => state.running).filter((run): run is Promise<void> => run !== null);
	for (const name of [...jobs.keys()]) cancelJob(name);
	if (watchdog) clearInterval(watchdog);
	watchdog = undefined;
	if (running.length === 0) return;
	let timer: ReturnType<typeof setTimeout> | undefined;
	await Promise.race([
		Promise.allSettled(running),
		new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); timer.unref(); }),
	]);
	if (timer) clearTimeout(timer);
}

/** Run a registered job now (still single-flight). Resolves when that run settles. */
export function runJobNow(name: string): Promise<void> {
	const state = jobs.get(name);
	if (!state) return Promise.resolve();
	if (state.running) { state.health.overruns += 1; return state.running; }
	return start(state);
}

export function isJobRegistered(name: string): boolean {
	return jobs.has(name);
}

export function jobHealthSnapshot(): JobHealth[] {
	return [...jobs.values()].map(state => ({
		name: state.definition.name,
		schedule: describeSchedule(state.definition.schedule),
		leaderOnly: state.definition.leaderOnly === true,
		deadlineMs: state.definition.deadlineMs,
		running: state.running !== null,
		runningSince: state.runningSince === null ? null : new Date(state.runningSince).toISOString(),
		nextRunAt: state.nextRunAt === null ? null : new Date(state.nextRunAt).toISOString(),
		...state.health,
	})).sort((a, b) => a.name.localeCompare(b.name));
}
