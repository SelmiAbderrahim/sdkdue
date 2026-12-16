/** Reminder settings, one row per account; a missing row means the defaults. The job is not here. */
import { db, DEFAULT_OVERDUE_REMINDER_DAYS, DEFAULT_REMINDER_STAGES, reminderPlan } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { markSetupSteps } from "../engagement/setup-progress";

export interface ReminderPlanView {
	stagesDays: number[];
	enabled: boolean;
	includeOwnerEmail: boolean;
	/** Days between reminders after the date while a target stays overdue; 0 = off. */
	overdueEveryDays: number;
}

export async function getReminderPlan(userId: string): Promise<ReminderPlanView> {
	const [row] = await db
		.select({ stagesDays: reminderPlan.stagesDays, enabled: reminderPlan.enabled, includeOwnerEmail: reminderPlan.includeOwnerEmail, overdueEveryDays: reminderPlan.overdueEveryDays })
		.from(reminderPlan)
		.where(eq(reminderPlan.userId, userId));
	return row ?? { stagesDays: [...DEFAULT_REMINDER_STAGES], enabled: true, includeOwnerEmail: false, overdueEveryDays: DEFAULT_OVERDUE_REMINDER_DAYS };
}

export async function updateReminderPlan(userId: string, input: Partial<ReminderPlanView>): Promise<ReminderPlanView> {
	const updatedAt = new Date().toISOString();
	await db.transaction(async (tx) => {
		await tx.insert(reminderPlan).values({ userId, ...input }).onConflictDoUpdate({ target: reminderPlan.userId, set: { ...input, updatedAt } });
		await markSetupSteps(userId, ["reminders"], tx);
	});
	return getReminderPlan(userId);
}
