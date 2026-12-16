// The shell's targets. Navigation items are marked in one place (`_app.tsx`, the `guide` field of `PRODUCT_NAV`); below
// `lg` they live in the drawer the menu button opens.
import type { LiveGuideTargetKind } from "../types";

export const SHELL_TARGETS = {
	"nav.menu": "open",
	"nav.portfolio": "nav",
	"nav.import": "nav",
	"nav.reminders": "nav",
	"nav.channels": "nav",
	"nav.api-keys": "nav",
} as const satisfies Record<string, LiveGuideTargetKind>;

/** What an opener is called: the label key it prints itself (see `GUIDE_OPENER_KEYS`). */
export const SHELL_OPENER_KEYS: Partial<Record<keyof typeof SHELL_TARGETS, string>> = {
	"nav.menu": "common:nav.openMenu",
};
