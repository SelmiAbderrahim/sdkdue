// Every live guide, by id (one registry). Each guide is one file of `guides/`, named by its id, exporting
// its definition; this module collects them, so adding a guide never edits a shared list. The runtime's lazy chunk
// holds it; the entry never imports it. A topic of `LIVE_GUIDE_IDS` without a definition is not offered in the picker,
// and `catalogue.test.ts` fails on it.
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuide } from "./types";

const MODULES = import.meta.glob<Record<string, unknown>>("./guides/*.ts", { eager: true });

function isGuide(value: unknown): value is LiveGuide {
	return typeof value === "object" && value !== null && typeof (value as LiveGuide).id === "string" && Array.isArray((value as LiveGuide).steps);
}

/** Each file's guides, by the file's name: a test holds every file to one guide whose id is its name. */
export const LIVE_GUIDE_FILES: Readonly<Record<string, readonly LiveGuide[]>> = Object.fromEntries(
	Object.entries(MODULES).map(([path, module]) => [path.replace(/^\.\/guides\/|\.ts$/g, ""), Object.values(module).filter(isGuide)]),
);

export const LIVE_GUIDES: Readonly<Partial<Record<LiveGuideId, LiveGuide>>> = Object.fromEntries(
	Object.values(LIVE_GUIDE_FILES).flat().map((guide) => [guide.id, guide]),
);
