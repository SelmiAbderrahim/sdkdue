// A sentence of the guide cut into what is drawn: plain runs and controls named by the key the control
// itself prints (`<ui>common:nav.channels</ui>`), translated when drawn so the name always equals the control's label.
// Pages draw a control as `<strong>`, cards as a `<bdi>` chip. Pure.
import type { LiveGuideTarget } from "./targets";
import { PORTFOLIO_OPENER_KEYS } from "./targets/portfolio";
import { SHELL_OPENER_KEYS } from "./targets/shell";

export type GuideTextPart =
	| { kind: "text"; text: string }
	/** A control by the key it prints. */
	| { kind: "key"; key: string };

const UI = /<ui>([^<>]+)<\/ui>/g;
/** `namespace:key`, both made of letters, digits, `_`, `-` and `.`. */
export const GUIDE_UI_KEY = /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+$/;

export function parseGuideText(text: string): GuideTextPart[] {
	const parts: GuideTextPart[] = [];
	let last = 0;
	for (const match of text.matchAll(UI)) {
		const at = match.index ?? 0;
		if (at > last) parts.push({ kind: "text", text: text.slice(last, at) });
		const key = match[1]!.trim();
		parts.push(GUIDE_UI_KEY.test(key) ? { kind: "key", key } : { kind: "text", text: match[0] });
		last = at + match[0].length;
	}
	if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
	return parts;
}

/** The keys a sentence names its controls by, in order. */
export function guideUiKeys(text: string): string[] {
	return parseGuideText(text).flatMap((part) => (part.kind === "key" ? [part.key] : []));
}

/** The first control a sentence names: what a commit step's line says to select. */
export function firstControl(text: string): string | null {
	return guideUiKeys(text)[0] ?? null;
}

/** The text a reader reads, each control replaced by `label(key)`: for metadata, structured data and search. */
export function guidePlainText(text: string, label: (key: string) => string): string {
	return parseGuideText(text).map((part) => (part.kind === "key" ? label(part.key) : part.text)).join("");
}

/**
 * What an opener is called: the label key the opener itself prints, so "Open {opener}, then {control}." names it as the
 * screen does. Every target used as an opener, or as the shell's own opener, has one (a test says so).
 */
export const GUIDE_OPENER_KEYS: Readonly<Partial<Record<LiveGuideTarget, string>>> = {
	...SHELL_OPENER_KEYS,
	...PORTFOLIO_OPENER_KEYS,
};
