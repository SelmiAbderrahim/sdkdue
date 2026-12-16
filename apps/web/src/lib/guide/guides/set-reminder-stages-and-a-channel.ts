import type { LiveGuide } from "../types";

/**
 * The reminder plan (on/off, stages, save), then a channel the reminders go to (type, name, add). The save bar shows
 * only while the plan has changes: with nothing changed there is nothing to save, so the save
 * step passes when its control is absent; with changes it ends only on the `reminder-plan-saved` proof.
 */
export const setReminderStagesAndAChannel: LiveGuide = {
	id: "set-reminder-stages-and-a-channel",
	keywords: ["reminder", "email", "slack", "channel"],
	next: "push-from-ci-with-an-api-key",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.reminders", advanceOn: { type: "route", match: "/dashboard/settings/reminders" }, nextAction: "click-target" },
		{ id: "switch", topicStep: "switch", target: "reminders.enabled", route: "/dashboard/settings/reminders", advanceOn: { type: "manual" } },
		{ id: "stages", topicStep: "stages", target: "reminders.stages", route: "/dashboard/settings/reminders", advanceOn: { type: "manual" } },
		{ id: "save", topicStep: "save", target: "reminders.save", route: "/dashboard/settings/reminders", commit: true, passWhenAbsent: true, numberWith: "stages", advanceOn: { type: "done", signal: "reminder-plan-saved" } },
		{ id: "channels", topicStep: "channels", target: "nav.channels", advanceOn: { type: "route", match: "/dashboard/settings/channels" }, nextAction: "click-target" },
		{ id: "add", topicStep: "add", target: "channels.add", route: "/dashboard/settings/channels", advanceOn: { type: "appear", target: "channel-form.type" }, nextAction: "click-target" },
		{ id: "type", topicStep: "details", target: "channel-form.type", advanceOn: { type: "manual" }, allowOutside: true },
		{ id: "name", topicStep: "details", target: "channel-form.name", advanceOn: { type: "value", valid: "filled" }, keyboard: true },
		{ id: "create", topicStep: "create", target: "channel-form.submit", commit: true, advanceOn: { type: "done", signal: "channel-created" }, needs: ["add"] },
	],
};
