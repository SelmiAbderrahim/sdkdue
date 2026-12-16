import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	cancelJob,
	cancelLeaderJobs,
	configureJobRunnerForTests,
	describeSchedule,
	isJobRegistered,
	jobHealthSnapshot,
	nextFireAt,
	registerJob,
	runJobNow,
	stopAllJobs,
} from "./job-runner";

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const health = (name: string) => jobHealthSnapshot().find(job => job.name === name)!;
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; };

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date("2026-11-28T00:00:00.000Z"));
	configureJobRunnerForTests({ clock: () => Date.now(), log });
	log.info.mockReset(); log.warn.mockReset(); log.error.mockReset();
});
afterEach(async () => {
	await stopAllJobs(10);
	vi.useRealTimers();
});

describe("schedules", () => {
	it("aligns periods to the epoch and computes UTC wall-clock times", () => {
		const from = Date.parse("2026-11-28T10:00:03.000Z");
		expect(new Date(nextFireAt({ everyMs: 5000 }, from)).toISOString()).toBe("2026-11-28T10:00:05.000Z");
		expect(new Date(nextFireAt({ dailyUtc: { hour: 3, minute: 0 } }, from)).toISOString()).toBe("2026-11-29T03:00:00.000Z");
		expect(new Date(nextFireAt({ dailyUtc: { hour: 11, minute: 30 } }, from)).toISOString()).toBe("2026-11-28T11:30:00.000Z");
		expect(new Date(nextFireAt({ monthlyUtc: { date: 1, hour: 6, minute: 0 } }, from)).toISOString()).toBe("2026-12-01T06:00:00.000Z");
		expect(new Date(nextFireAt({ monthlyUtc: { date: 28, hour: 12, minute: 0 } }, from)).toISOString()).toBe("2026-11-28T12:00:00.000Z");
		expect(describeSchedule({ everyMs: 5000 })).toBe("every 5000 ms");
		expect(describeSchedule({ dailyUtc: { hour: 3, minute: 5 } })).toBe("daily 03:05 UTC");
		expect(describeSchedule({ monthlyUtc: { date: 1, hour: 6, minute: 0 } })).toBe("monthly day 1 06:00 UTC");
	});

	it("rejects missing deadlines and sub-second periods", () => {
		expect(() => registerJob({ name: "bad", schedule: { everyMs: 5000 }, deadlineMs: 0, run: () => undefined })).toThrow();
		expect(() => registerJob({ name: "bad", schedule: { everyMs: 10 }, deadlineMs: 100, run: () => undefined })).toThrow();
	});
});

describe("single flight", () => {
	it("skips and counts a tick while the previous run is still going", async () => {
		const gate = deferred();
		const run = vi.fn(() => gate.promise);
		registerJob({ name: "slow", schedule: { everyMs: 1000 }, deadlineMs: 60_000, run });
		await vi.advanceTimersByTimeAsync(3500);
		expect(run).toHaveBeenCalledTimes(1);
		expect(health("slow")).toMatchObject({ running: true, overruns: 2, runs: 1 });
		gate.resolve();
		await vi.advanceTimersByTimeAsync(1000);
		expect(run).toHaveBeenCalledTimes(2);
		expect(health("slow").lastOutcome).toBe("ok");
	});

	it("does not register twice: re-registration replaces the timer", async () => {
		const first = vi.fn(), second = vi.fn();
		registerJob({ name: "dup", schedule: { everyMs: 1000 }, deadlineMs: 500, run: first });
		registerJob({ name: "dup", schedule: { everyMs: 1000 }, deadlineMs: 500, run: second });
		await vi.advanceTimersByTimeAsync(3000);
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(3);
		expect(jobHealthSnapshot().filter(job => job.name === "dup")).toHaveLength(1);
	});

	it("keeps the single-flight claim across a re-registration while a run is in flight", async () => {
		const gate = deferred();
		const second = vi.fn();
		registerJob({ name: "swap", schedule: { everyMs: 1000 }, deadlineMs: 60_000, run: () => gate.promise });
		await vi.advanceTimersByTimeAsync(1000);
		registerJob({ name: "swap", schedule: { everyMs: 1000 }, deadlineMs: 60_000, run: second });
		await vi.advanceTimersByTimeAsync(2000);
		expect(second).not.toHaveBeenCalled();
		gate.resolve();
		await vi.advanceTimersByTimeAsync(1000);
		expect(second).toHaveBeenCalledTimes(1);
	});
});

describe("deadlines", () => {
	it("aborts at the deadline and records a timeout", async () => {
		let aborted = false;
		registerJob({ name: "hung", schedule: { everyMs: 60_000 }, deadlineMs: 1000, run: signal => new Promise<void>((_resolve, reject) => {
			signal.addEventListener("abort", () => { aborted = true; reject(signal.reason); });
		}) });
		await vi.advanceTimersByTimeAsync(60_000 + 1000);
		expect(aborted).toBe(true);
		expect(health("hung")).toMatchObject({ running: false, timeouts: 1, lastOutcome: "timeout", consecutiveFailures: 1 });
		expect(log.error).toHaveBeenCalledWith(expect.stringContaining('"event":"job.timeout"'));
	});

	it("abandons a run that ignores its signal so the job keeps its cadence", async () => {
		const run = vi.fn(() => new Promise<void>(() => undefined));
		registerJob({ name: "stuck", schedule: { everyMs: 10_000 }, deadlineMs: 1000, run });
		await vi.advanceTimersByTimeAsync(10_000 + 2000);
		expect(health("stuck")).toMatchObject({ running: false, abandoned: 1, lastOutcome: "abandoned" });
		await vi.advanceTimersByTimeAsync(10_000);
		expect(run).toHaveBeenCalledTimes(2);
	});

	it("logs one overrun line when a run exceeds its deadline", async () => {
		const gate = deferred();
		registerJob({ name: "long", schedule: { everyMs: 1000 }, deadlineMs: 20_000, run: () => gate.promise });
		await vi.advanceTimersByTimeAsync(1000 + 31_000);
		const overruns = log.warn.mock.calls.filter(([line]) => String(line).includes("job.overrun"));
		expect(overruns).toHaveLength(1);
		gate.resolve();
	});
});

describe("error isolation", () => {
	it("survives throws and rejections and logs safe metadata only", async () => {
		let calls = 0;
		registerJob({ name: "flaky", schedule: { everyMs: 1000 }, deadlineMs: 500, run: () => {
			calls++;
			if (calls === 1) throw Object.assign(new Error("secret https://hooks.example/abc"), { code: "ECONNRESET" });
			if (calls === 2) return Promise.reject(new TypeError("boom token=123"));
			return undefined;
		} });
		await vi.advanceTimersByTimeAsync(3000);
		expect(calls).toBe(3);
		expect(health("flaky")).toMatchObject({ failures: 2, consecutiveFailures: 0, lastOutcome: "ok" });
		const lines = log.error.mock.calls.map(([line]) => String(line));
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain('"code":"ECONNRESET"');
		for (const line of lines) { expect(line).not.toContain("secret"); expect(line).not.toContain("token"); }
	});
});

describe("lifecycle", () => {
	it("runs on start when asked and on demand, still single flight", async () => {
		const run = vi.fn();
		registerJob({ name: "eager", schedule: { everyMs: 60_000 }, deadlineMs: 500, runOnStart: true, run });
		await vi.advanceTimersByTimeAsync(0);
		expect(run).toHaveBeenCalledTimes(1);
		await runJobNow("eager");
		expect(run).toHaveBeenCalledTimes(2);
		await runJobNow("missing");
	});

	it("cancels leader-only jobs on leadership loss and everything on shutdown", async () => {
		const leader = vi.fn(), replica = vi.fn();
		let aborted = false;
		registerJob({ name: "leader", schedule: { everyMs: 1000 }, deadlineMs: 500, leaderOnly: true, run: leader });
		registerJob({ name: "replica", schedule: { everyMs: 1000 }, deadlineMs: 5000, run: signal => new Promise<void>(resolve => signal.addEventListener("abort", () => { aborted = true; resolve(); })) });
		cancelLeaderJobs();
		expect(isJobRegistered("leader")).toBe(false);
		await vi.advanceTimersByTimeAsync(1000);
		expect(leader).not.toHaveBeenCalled();
		expect(health("replica").running).toBe(true);
		const stopping = stopAllJobs(1000);
		await vi.advanceTimersByTimeAsync(0);
		await stopping;
		expect(aborted).toBe(true);
		expect(jobHealthSnapshot()).toEqual([]);
		await vi.advanceTimersByTimeAsync(5000);
		expect(replica).not.toHaveBeenCalled();
		cancelJob("unknown");
	});

	it("bounds the shutdown wait for a run that never settles", async () => {
		registerJob({ name: "deaf", schedule: { everyMs: 1000 }, deadlineMs: 60_000, run: () => new Promise<void>(() => undefined) });
		await vi.advanceTimersByTimeAsync(1000);
		const stopping = stopAllJobs(2000);
		await vi.advanceTimersByTimeAsync(2000);
		await expect(stopping).resolves.toBeUndefined();
	});

	it("re-arms and counts a missed tick when the timer did not fire", async () => {
		const run = vi.fn();
		registerJob({ name: "late", schedule: { everyMs: 60_000 }, deadlineMs: 1000, run });
		// Simulate a stalled event loop / clock jump: wall time moves without timers firing.
		vi.setSystemTime(Date.now() + 5 * 60_000);
		await vi.advanceTimersByTimeAsync(15_000);
		expect(health("late").missedTicks).toBeGreaterThanOrEqual(1);
		expect(run).toHaveBeenCalled();
		expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('"event":"job.missed"'));
	});

	it("re-arms waits longer than the timer cap", async () => {
		const run = vi.fn();
		registerJob({ name: "monthly", schedule: { monthlyUtc: { date: 1, hour: 6, minute: 0 } }, deadlineMs: 1000, run });
		expect(health("monthly").nextRunAt).toBe("2026-12-01T06:00:00.000Z");
		await vi.advanceTimersByTimeAsync(3 * 86_400_000 + 6 * 3_600_000 - 1);
		expect(run).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2);
		expect(run).toHaveBeenCalledTimes(1);
	});
});
