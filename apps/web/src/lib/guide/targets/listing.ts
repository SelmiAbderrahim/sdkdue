// A listing's page (`/dashboard/listings/$listingId`): its header, the Overview's targets and status help, the Evidence
// and Extensions tabs, and their dialogs.
import type { LiveGuideTargetKind } from "../types";

export const LISTING_TARGETS = {
	"listing.header": "region",
	"listing.targets": "region",
	"listing.status-help": "nav",
	"listing.tab.evidence": "tab",
	"listing.tab.extensions": "tab",
	"extensions.add": "open",
	"extension-form.rule": "field",
	"extension-form.state": "field",
	"extension-form.until": "field",
	"extension-form.confirmed": "field",
	"extension-form.submit": "commit",
	"evidence.add": "open",
	"evidence-form.kind": "field",
	"evidence-form.url": "field",
	"evidence-form.target-sdk": "field",
	"evidence-form.submit": "commit",
} as const satisfies Record<string, LiveGuideTargetKind>;
