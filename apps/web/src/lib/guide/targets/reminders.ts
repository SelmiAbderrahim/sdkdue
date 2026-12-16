// The reminder plan (`/dashboard/settings/reminders`) and the channels page (`/dashboard/settings/channels`) with its
// add dialog.
import type { LiveGuideTargetKind } from "../types";

export const REMINDER_TARGETS = {
	"reminders.enabled": "field",
	"reminders.stages": "region",
	"reminders.save": "commit",
	"channels.add": "open",
	"channel-form.type": "field",
	"channel-form.name": "field",
	"channel-form.submit": "commit",
} as const satisfies Record<string, LiveGuideTargetKind>;
