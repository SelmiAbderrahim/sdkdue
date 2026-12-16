// The lock session failing: a fake driver, since a real server reconnects too quietly to observe.
import { afterEach, describe, expect, it, vi } from "vitest";

const { answers, sessions } = vi.hoisted(() => ({
	answers: [] as Array<() => Promise<Array<{ locked: boolean }>>>,
	sessions: [] as Array<{ end: ReturnType<typeof vi.fn> }>,
}));

vi.mock("postgres", () => ({
	default: () => {
		const session = Object.assign(() => (answers.shift() ?? (() => Promise.resolve([{ locked: true }])))(), { end: vi.fn(async () => Promise.reject(new Error("already closed"))) });
		sessions.push(session);
		return session;
	},
}));

const { startSchedulerLeadership } = await import("./leader-election");

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	answers.length = 0;
	sessions.length = 0;
});

describe("scheduler leadership when the lock session fails", () => {
	it("gives leadership up, opens a new session and takes it back", async () => {
		vi.useFakeTimers();
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const events: string[] = [];
		answers.push(
			() => Promise.resolve([{ locked: true }]),
			() => Promise.reject(new Error("reset")),
			() => Promise.resolve([{ locked: true }]),
			() => Promise.reject("gone"),
		);
		const handle = startSchedulerLeadership({
			retryMs: 100,
			databaseUrl: "postgres://unused",
			onElected: () => void events.push("elected"),
			onLost: () => {
				events.push("lost");
				throw new Error("stop failed");
			},
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(100);
		expect(handle.isLeader()).toBe(false);
		expect(sessions).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(100);
		expect(handle.isLeader()).toBe(true);
		await vi.advanceTimersByTimeAsync(100);
		expect(events).toEqual(["elected", "lost", "elected", "lost"]);
		expect(error).toHaveBeenCalled();
		await handle.stop();
	});

	it("treats a lock query that never answers as lost", async () => {
		vi.useFakeTimers();
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		answers.push(() => Promise.resolve([{ locked: true }]), () => new Promise(() => undefined));
		const handle = startSchedulerLeadership({ retryMs: 100, databaseUrl: "postgres://unused", onElected: () => undefined, onLost: () => undefined });
		await vi.advanceTimersByTimeAsync(100);
		await vi.advanceTimersByTimeAsync(6000);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining("timed out"));
		await handle.stop();
	});

	it("needs a database address", () => {
		vi.stubEnv("DATABASE_URL", "");
		expect(() => startSchedulerLeadership({ onElected: () => undefined, onLost: () => undefined })).toThrow(/DATABASE_URL/);
		vi.unstubAllEnvs();
	});
});
