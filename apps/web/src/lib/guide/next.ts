// The done card's "Next guide": the next unfinished guide of the same group first; then the guide's own `next` when the person has not finished it, otherwise the
// first guide after it in the inventory's order (wrapping round) that is still to do. So the chain reaches every live
// guide however the `next` links loop, and never offers one already completed.
import { LIVE_GUIDE_IDS, type LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuide } from "./types";

export function nextGuideAfter(id: LiveGuideId, available: Readonly<Partial<Record<LiveGuideId, LiveGuide>>>, completed: readonly LiveGuideId[], groupOf: (guide: LiveGuideId) => string | undefined = () => undefined, isPast: (guide: LiveGuideId) => boolean = () => false): LiveGuideId | null {
	// Never a guide the account is past: a "first item" guide once it has items.
	const open = (candidate: LiveGuideId) => candidate !== id && Boolean(available[candidate]) && !completed.includes(candidate) && !isPast(candidate);
	const own = available[id]?.next;
	const at = LIVE_GUIDE_IDS.indexOf(id);
	// The next unfinished guide of the same group comes first: the guide's own `next` when it is one of them,
	// else the first of them after this one in the inventory's order.
	const group = groupOf(id);
	if (group !== undefined) {
		if (own && open(own) && groupOf(own) === group) return own;
		for (let step = 1; step < LIVE_GUIDE_IDS.length; step++) {
			const candidate = LIVE_GUIDE_IDS[(at + step) % LIVE_GUIDE_IDS.length]!;
			if (open(candidate) && groupOf(candidate) === group) return candidate;
		}
	}
	if (own && open(own)) return own;
	for (let step = 1; step < LIVE_GUIDE_IDS.length; step++) {
		const candidate = LIVE_GUIDE_IDS[(at + step) % LIVE_GUIDE_IDS.length]!;
		if (open(candidate)) return candidate;
	}
	return null;
}
