// The signal of each live guide's last commit step, entry-safe: no guide file is imported here, so the dashboard's
// entry chunk can notice a guide's work done outside the tour. `catalogue.test.ts` holds it equal to the guides.
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuideSignal } from "./types";

export const GUIDE_FINAL_SIGNALS: Readonly<Partial<Record<LiveGuideId, LiveGuideSignal>>> = {
	"add-your-first-listing": "listing-created",
	"import-a-portfolio-from-csv": "import-applied",
	"record-an-extension": "extension-saved",
	"add-upgrade-evidence": "evidence-added",
	"set-reminder-stages-and-a-channel": "channel-created",
	"push-from-ci-with-an-api-key": "api-key-created",
	"export-the-exception-register": "register-exported",
};

/** The guides whose last commit step waits for this signal. */
export const guidesFinishedBy = (signal: LiveGuideSignal): LiveGuideId[] =>
	(Object.entries(GUIDE_FINAL_SIGNALS) as [LiveGuideId, LiveGuideSignal][]).filter(([, final]) => final === signal).map(([id]) => id);
