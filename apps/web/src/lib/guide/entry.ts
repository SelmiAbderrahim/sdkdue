// What the dashboard's entry chunk may hold of the live guide: the target attribute and its two writers,
// the page signal, and the deep link's parameter and shape. Nothing here imports a value from the registry of targets,
// the list of guides or `@sdkdue/db/guide-ids`: a module the entry imports is in the entry whole, with every export any
// lazy chunk uses. `entry-imports.test.ts` holds this file (and the other entry modules) to that.
import type { LiveGuideTarget } from "./targets";
import type { LiveGuideSignal } from "./types";

/** The attribute that names a target. Never a class or a test id. */
export const GUIDE_ATTRIBUTE = "data-guide";

/** The props that name a target on a component: `<Button {...guideTarget('api-keys.create')} />`. */
export function guideTarget(name: LiveGuideTarget): { "data-guide": LiveGuideTarget } {
	return { [GUIDE_ATTRIBUTE]: name } as { "data-guide": LiveGuideTarget };
}

/**
 * The target name of a navigation item: `nav.<key>`, written once by the shell on every item it draws. A test holds
 * every `nav.*` name of the registry to an item of the navigation.
 */
export function guideNavTarget(key: string): { "data-guide": string } {
	return { [GUIDE_ATTRIBUTE]: `nav.${key}` };
}

/** The query parameter of the deep link `/dashboard?guide=<id>` (equal to `GUIDE_QUERY_PARAM`; a test says so). */
export const GUIDE_LINK_PARAM = "guide";

/** Whether a value has the shape of a guide id; the lazy runtime then says whether it is a live guide. */
export function guideLinkValue(value: unknown): string | undefined {
	return typeof value === "string" && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : undefined;
}

type GuideSignalListener = (signal: LiveGuideSignal) => void;
let signalListener: GuideSignalListener | null = null;

let offTourListener: GuideSignalListener | null = null;

/**
 * The page says a write a guide may wait for has succeeded: called from the mutation's `onSuccess`, never from a
 * click, with a name of `LIVE_GUIDE_SIGNALS`. The running guide hears it; the mount hears it too, to record a guide
 * whose last step was done outside the tour. With `guideTarget` it is the only change a guide makes to a
 * component.
 */
export function guideDid(signal: LiveGuideSignal): void {
	signalListener?.(signal);
	offTourListener?.(signal);
}

/** The mount listens for work done outside a running guide; `null` stops listening. */
export function listenToGuideSignalsOffTour(listener: GuideSignalListener | null): void {
	offTourListener = listener;
}

/** The running guide listens to `guideDid`; `null` stops listening. One listener at a time. */
export function listenToGuideSignals(listener: GuideSignalListener | null): void {
	signalListener = listener;
}

/** The "Guide me" button's id: the picker and a stopped guide give the focus back to it. */
export const GUIDE_LAUNCHER_ID = "guide-launcher";
