// The live guide's data ("Guide me", `docs/frontend.md`): the in-app guide that leads a person through
// a task on the real dashboard. Pure data and pure rules, no word of any language: the engine, the catalogue of
// guides, the picker and the public guide ("Show me in the app") all read it.
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuideTarget } from "./targets";

/**
 * What a target is, which decides what the guide may do with it. `commit` saves, sends, publishes, pays, deletes,
 * submits or confirms: the guide points at it and never presses it.
 */
export const LIVE_GUIDE_TARGET_KINDS = ["nav", "tab", "open", "field", "region", "commit"] as const;
export type LiveGuideTargetKind = (typeof LIVE_GUIDE_TARGET_KINDS)[number];

/** The kinds "Do it for me" may act on: they open or move, and write nothing. */
export const LIVE_GUIDE_DOABLE_KINDS: readonly LiveGuideTargetKind[] = ["nav", "tab", "open"];

/** The predicates a `value` step ends by: a closed list, never a function in the data. */
export const LIVE_GUIDE_VALUE_PREDICATES = ["filled", "checked", "chosen"] as const;
export type LiveGuideValuePredicate = (typeof LIVE_GUIDE_VALUE_PREDICATES)[number];

/** How a step ends. */
export type LiveGuideAdvance =
	/** The person selects the target. */
	| { type: "click" }
	/** The person lands on a route template of the dashboard (`/dashboard/import`). */
	| { type: "route"; match: string }
	/** Another target is on the page (a dialog opened, a saved state shown). */
	| { type: "appear"; target: LiveGuideTarget }
	/** The target holds a value. */
	| { type: "value"; valid: LiveGuideValuePredicate }
	/** "Next". */
	| { type: "manual" }
	/**
	 * The page said the step's write succeeded: `guideDid('<signal>')` from its mutation's `onSuccess`. With the
	 * `appear` of a success target, the only end of a commit step.
	 */
	| { type: "done"; signal: LiveGuideSignal };

/**
 * What a page says through `guideDid` when a write a guide waits for has succeeded: a closed list, raised only from a
 * mutation's `onSuccess`, never from a click.
 */
export const LIVE_GUIDE_SIGNALS = [
	"api-key-created",
	"channel-created",
	"evidence-added",
	"extension-saved",
	"import-applied",
	"import-previewed",
	"listing-created",
	"preferences-saved",
	"register-exported",
	"reminder-plan-saved",
	"support-sent",
] as const;
export type LiveGuideSignal = (typeof LIVE_GUIDE_SIGNALS)[number];

export const LIVE_GUIDE_PLACEMENTS = ["auto", "top", "bottom", "start", "end"] as const;
export type LiveGuidePlacement = (typeof LIVE_GUIDE_PLACEMENTS)[number];

interface LiveGuideStepBase {
	/** Lower-case kebab-case, unique in its guide: the key of its own sentence, if it has one. */
	id: string;
	/** The written step it belongs to: a step id of the topic of the same id. Its title is the card's. */
	topicStep: string;
	/** What the cutout shows. None: a centred card. */
	target?: LiveGuideTarget;
	/**
	 * What opens the target when it is not on the page: a menu's button. While the target is absent and the opener is
	 * there, the cutout is on the opener and the sentence names both. Its kind is `open` or `nav`. A navigation item's
	 * opener on a phone is the menu button, without being named here.
	 */
	opener?: LiveGuideTarget;
	/**
	 * The route template the step happens on: a path, with `:param` segments, and optionally `?panel=<value>` or
	 * `?tab=<value>`. No other search parameter is ever read (`location.ts`).
	 */
	route?: string;
	advanceOn: LiveGuideAdvance;
	/**
	 * The person uses what the target opens over the page (a select's list, a date picker's panel): those popups are
	 * lit with the target. The rest of the page stays dimmed.
	 */
	allowOutside?: boolean;
	placement?: LiveGuidePlacement;
	/**
	 * The step may be passed without doing it, and the page passes it by itself once the next step stands (a test the
	 * person need not run). Every step the person does by hand offers "Skip this step".
	 */
	optional?: boolean;
	/**
	 * The earlier steps (their ids) this step cannot stand without: "Skip this step" and "I'll do it later" pass every
	 * later step that needs a skipped one, and the guide ends paused when none is left. Absent: it needs none.
	 */
	needs?: readonly string[];
	/**
	 * "Next" sets up the following step (a channel type that brings its own fields, a field ticked that brings the
	 * summary): it is offered only once the following step stands on the page. Until then the card offers "Skip this step".
	 */
	nextWhen?: "next-stands";
	/**
	 * The step only reads what is on the page and has nothing to show when its part is absent (a setup checklist the
	 * account no longer shows, a "Confirmed by" line where there is nothing to confirm): passed in silence.
	 */
	passWhenAbsent?: boolean;
	/**
	 * The step says the guide cannot go further on this account (a list with nothing in it at all): shown only
	 * when its target is (with `passWhenAbsent`), it offers Finish, and finishing ends the guide paused, never done.
	 */
	endsWhenShown?: boolean;
	/**
	 * A part of the page that shows only once this step's work exists (a domain already attached): while it shows,
	 * the step is already done and the guide passes it (an account that did it before never loops back to it).
	 */
	doneWhen?: LiveGuideTarget;
	/**
	 * The step is shown only when this fact about the account holds: read before the guide starts
	 * from the dashboard's cached data, so "Step N of M" is fixed for the whole run. A shown `endsWhenShown` step is the
	 * last numbered step; a step whose fact does not hold (or is unknown) has no number of its own.
	 */
	shownWhen?: LiveGuideStepFact;
	/**
	 * The step stands or not by what the person does during the guide (a save bar that shows only with changes, a date
	 * field only for an approved extension): it carries the number of this other step of the guide, so the total never
	 * moves. Every `passWhenAbsent` step has `shownWhen` or `numberWith` (`numbering.test.ts`).
	 */
	numberWith?: string;
	/** The person does this step with the keyboard inside its target (typing, arrow keys): the card leaves the focus there. */
	keyboard?: boolean;
	/** A sentence of the step's own for a page state, by the target that shows it (`guideTopics:<guide>.live.<step>-<variant>`). */
	variants?: Readonly<Partial<Record<LiveGuideTextVariant, LiveGuideTarget>>>;
}

/** Facts about the account a step's presence follows (`shownWhen`), answered by `stepFactHolds` (`facts.ts`). */
export const LIVE_GUIDE_STEP_FACTS = ["portfolioEmpty"] as const;
export type LiveGuideStepFact = (typeof LIVE_GUIDE_STEP_FACTS)[number];

/** "Step N of M" for one run, fixed before it starts: each step's number (by index) and the total. */
export interface LiveGuideNumbering {
	numbers: readonly number[];
	total: number;
}

/**
 * The page states a step's sentence may follow: `present` — the named target is on the page; `absent` — it is not.
 * The words are `guideTopics:<guide>.live.<step>-present` / `-absent`.
 */
export const LIVE_GUIDE_TEXT_VARIANTS = ["present", "absent"] as const;
export type LiveGuideTextVariant = (typeof LIVE_GUIDE_TEXT_VARIANTS)[number];

/**
 * A step. `commit: true` is a step on a control that saves, sends, publishes, pays, deletes, submits or confirms: it has
 * no "Next" and nothing the guide could do for the person, and the types say so: a `nextAction` other than `'none'`
 * beside `commit: true` does not compile.
 */
export type LiveGuideStep = LiveGuideStepBase &
	(
		| { commit: true; nextAction?: "none" }
		| {
				commit?: false;
				/** What "Do it for me" does: select the target, or go to the parameterless `route` the step ends on. */
				nextAction?: "click-target" | "navigate" | "none";
		  }
	);

export interface LiveGuide {
	/** The topic's id (its English slug): its group, title and steps come from the topic. */
	id: LiveGuideId;
	/** Keys of the `guide` namespace (`keywords.<key>`), searched with the title. */
	keywords: readonly string[];
	/** Offered on the done card. */
	next?: LiveGuideId;
	/** The written steps no live step covers, each with the reason (a test reads it). */
	leftOut?: Readonly<Record<string, string>>;
	steps: readonly LiveGuideStep[];
}

/**
 * How long a step's target must be missing, on a page that is no longer arriving, before the guide moves back to an
 * earlier step. A loading page shows the navigation long before its content: without this wait a reload would take
 * the guide back to its first step, whose target is always there.
 */
export const LIVE_GUIDE_SETTLE_MS = 400;

/** How long a step's target may be missing before the card says where to go. */
export const LIVE_GUIDE_LOST_AFTER_MS = 4000;

/**
 * How long after the card took the focus a move of the focus the person did not cause (a Radix dialog that opened for
 * the step focusing itself) is taken back to the card.
 */
export const LIVE_GUIDE_FOCUS_RECLAIM_MS = 1000;

/**
 * The buttons of a step's card: "Back" on every step but the first, then at least one way forward: "Next", "Finish"
 * or "Do it for me"; "Skip this step" on a step only the person can do ("Finish" instead on the last one); "I'll do it
 * later" on a commit step. No card offers only "Back". "Next" never does anything on the page.
 */
export interface LiveGuideButtons {
	back: boolean;
	forward: "next" | "finish" | "do" | null;
	skip: boolean;
	later: boolean;
}

/** What the page says of the running step, for its buttons. */
export interface LiveGuideButtonContext {
	first: boolean;
	last: boolean;
	/** The person came back to the step, or resumed it. */
	held: boolean;
	/** What ends the step is true on the page now. */
	endTrue: boolean;
	/** The step's value holds on the page now (a `value` step). */
	valueHolds: boolean;
	/** A `nextWhen` step: the following step stands on the page now. Absent: taken as true. */
	nextReady?: boolean;
}
