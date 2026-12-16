// Every target of the live guide: the name a real component carries as `data-guide="<area>.<meaning>"`,
// and its kind, kept in one file per area under `targets/`. A name is added there first, then put on the component with `guideTarget('<name>')`. A test fails on a
// name no component carries, and on a guide step that names a target this list does not hold.
// Controls rendered twice (the sidebar and the drawer) share one name; the first visible wins.
import { GUIDE_ATTRIBUTE } from "./entry";
import type { LiveGuideTargetKind } from "./types";
import { DEVELOPER_TARGETS } from "./targets/developers";
import { IMPORT_TARGETS } from "./targets/imports";
import { LISTING_TARGETS } from "./targets/listing";
import { PORTFOLIO_TARGETS } from "./targets/portfolio";
import { REMINDER_TARGETS } from "./targets/reminders";
import { SHELL_TARGETS } from "./targets/shell";

export const LIVE_GUIDE_TARGETS = {
	...SHELL_TARGETS,
	...PORTFOLIO_TARGETS,
	...LISTING_TARGETS,
	...IMPORT_TARGETS,
	...REMINDER_TARGETS,
	...DEVELOPER_TARGETS,
} as const satisfies Record<string, LiveGuideTargetKind>;

export type LiveGuideTarget = keyof typeof LIVE_GUIDE_TARGETS;

/**
 * The targets a page draws only once a write has succeeded: the `appear` of one of them is proof of success, so it may
 * end a commit step. A target that is on the page before the action, or comes back when its dialog is cancelled, is
 * never on this list.
 */
export const LIVE_GUIDE_SUCCESS_TARGETS = ["api-key-dialog.secret"] as const satisfies readonly LiveGuideTarget[];
export type LiveGuideSuccessTarget = (typeof LIVE_GUIDE_SUCCESS_TARGETS)[number];

export function isLiveGuideSuccessTarget(name: unknown): name is LiveGuideSuccessTarget {
	return (LIVE_GUIDE_SUCCESS_TARGETS as readonly unknown[]).includes(name);
}

/** Lower-case kebab-case segments joined by dots, at least two: `<area>.<meaning>`. */
export const LIVE_GUIDE_TARGET_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;

export function isLiveGuideTarget(name: unknown): name is LiveGuideTarget {
	return typeof name === "string" && Object.prototype.hasOwnProperty.call(LIVE_GUIDE_TARGETS, name);
}

export function liveGuideTargetKind(name: LiveGuideTarget): LiveGuideTargetKind {
	return LIVE_GUIDE_TARGETS[name];
}

/** The CSS selector of a target. */
export function liveGuideSelector(name: LiveGuideTarget): string {
	return `[${GUIDE_ATTRIBUTE}="${name}"]`;
}
