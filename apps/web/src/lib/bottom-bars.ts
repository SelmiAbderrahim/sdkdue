/**
 * Bars anchored to the bottom of the page: a sticky `FormFooter` on a page, the live guide's
 * phone sheet. Each registers its element; the highest top edge among them, measured as the
 * bar's own height plus its `bottom` offset, is published on `<html>`
 * as `--bottom-bar-height`. Sizes come from a `ResizeObserver`, never from the scroll position. The "Guide me" button
 * and the corner notifications stand above it.
 *
 * @module lib/bottom-bars
 */

const bars = new Set<HTMLElement>();
export const BOTTOM_BAR_PROPERTY = "--bottom-bar-height";

/** How far above the viewport's bottom edge the bar reaches when it is stuck there. */
function reach(element: HTMLElement): number {
	if (!element.isConnected) return 0;
	const offset = Number.parseFloat(window.getComputedStyle(element).bottom);
	return element.getBoundingClientRect().height + (Number.isFinite(offset) && offset > 0 ? offset : 0);
}

let published = "";
function publish(): void {
	const height = Math.max(0, ...[...bars].map(reach));
	const value = height > 0 ? `${Math.ceil(height)}px` : "";
	if (value === published) return;
	published = value;
	const root = document.documentElement;
	if (value) root.style.setProperty(BOTTOM_BAR_PROPERTY, value);
	else root.style.removeProperty(BOTTOM_BAR_PROPERTY);
}

export interface BottomBar {
	/** Measures every bar again (for a caller that already observes its own size). */
	measure: () => void;
	dispose: () => void;
}

/**
 * Registers a bottom bar until `dispose` runs. A bar inside a dialog or sheet is not a page bar. With
 * `observe: false` the caller calls `measure` from its own `ResizeObserver`.
 */
export function registerBottomBar(element: HTMLElement, { observe = true }: { observe?: boolean } = {}): BottomBar {
	if (element.closest('[role="dialog"],[role="alertdialog"]')) return { measure: () => undefined, dispose: () => undefined };
	bars.add(element);
	publish();
	const observer = !observe || typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
	observer?.observe(element);
	return {
		measure: publish,
		dispose: () => {
			observer?.disconnect();
			bars.delete(element);
			publish();
		},
	};
}

/** Tests only. */
export function resetBottomBarsForTests(): void {
	bars.clear();
	publish();
}
