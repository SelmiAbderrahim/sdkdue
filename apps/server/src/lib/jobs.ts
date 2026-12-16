import { runDeadlineReminders } from "../services/reminders/run";
import { registerJob } from "./job-runner";

// ---------------------------------------------------------------------------
// The recurring jobs only the elected scheduler leader runs (`leaderOnly`), so a
// second replica never repeats them. Work that is safe on every replica belongs
// in `startWorkers()` in index.ts instead. Wall-clock times are UTC.
// ---------------------------------------------------------------------------

export function registerLeaderJobs(): void {
	// Staged deadline reminders. Every 15 minutes, so a stage reaches each time zone within a quarter
	// of an hour of 09:00 local; claims in `reminder_log` make a second run or a second leader send nothing twice.
	registerJob({
		name: "deadline-reminders",
		schedule: { everyMs: 15 * 60_000 },
		deadlineMs: 10 * 60_000,
		leaderOnly: true,
		runOnStart: true,
		run: async (signal) => {
			const summary = await runDeadlineReminders(signal);
			if (summary.messages || summary.failed || summary.errors) {
				console.info(`[reminders] accounts=${summary.accounts} messages=${summary.messages} failed=${summary.failed} skipped=${summary.skipped} errors=${summary.errors}`);
			}
		},
	});
}
