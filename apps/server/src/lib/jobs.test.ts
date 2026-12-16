import { afterEach, describe, expect, it, vi } from "vitest";
import { useCleanDatabase } from "../../test/db";
import { cancelLeaderJobs, isJobRegistered, runJobNow } from "./job-runner";
import { registerLeaderJobs } from "./jobs";

useCleanDatabase();
afterEach(() => {
	cancelLeaderJobs();
	vi.restoreAllMocks();
});

describe("leader jobs", () => {
	it("registers the reminder job, runs it against the database and drops it when leadership is lost", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		registerLeaderJobs();
		expect(isJobRegistered("deadline-reminders")).toBe(true);
		await runJobNow("deadline-reminders");
		expect(error).not.toHaveBeenCalled();
		cancelLeaderJobs();
		expect(isJobRegistered("deadline-reminders")).toBe(false);
	});
});
