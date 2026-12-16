// The "Guide me" button never stands on a page's last control: while it has its place, `<html>` carries
// `data-guide-launcher-zone` and `--guide-launcher-height`, and `.app-content` keeps that room at its end
// (`globals.css`). A dialog, the picker or a running guide that hides the button for a moment keeps the zone, so the
// page does not move under them. Entry-safe: React only.
import { useEffect } from "react";

export const GUIDE_LAUNCHER_ZONE_ATTRIBUTE = "data-guide-launcher-zone";
export const GUIDE_LAUNCHER_HEIGHT_PROPERTY = "--guide-launcher-height";
/** The button's height (44 px target) plus its offset from the bottom edge is covered by the zone's padding rule. */
export const GUIDE_LAUNCHER_HEIGHT = 44;

/**
 * Pages where the button is not drawn, each with its reason. A path matches itself and what is below it.
 */
export const GUIDE_HIDDEN_ROUTES: readonly { path: string; reason: string }[] = [
	{ path: "/dashboard/help", reason: "Help has its own inline entry; a second button showed next to it." },
];

export function guideLauncherHiddenOn(pathname: string): boolean {
	return GUIDE_HIDDEN_ROUTES.some(({ path }) => pathname === path || pathname.startsWith(`${path}/`));
}

export function useGuideLauncherZone(active: boolean): void {
	useEffect(() => {
		if (!active) return undefined;
		const root = document.documentElement;
		root.setAttribute(GUIDE_LAUNCHER_ZONE_ATTRIBUTE, "");
		root.style.setProperty(GUIDE_LAUNCHER_HEIGHT_PROPERTY, `${GUIDE_LAUNCHER_HEIGHT}px`);
		return () => {
			root.removeAttribute(GUIDE_LAUNCHER_ZONE_ATTRIBUTE);
			root.style.removeProperty(GUIDE_LAUNCHER_HEIGHT_PROPERTY);
		};
	}, [active]);
}

/** What a person presses or types in, and messages they must read: the launcher's box never stands on one. */
const NAVIGATION_SELECTOR = 'aside,nav,[role="navigation"]';
const CONTROL_SELECTOR = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="switch"],[role="checkbox"],[role="radio"],[role="combobox"],[role="tab"],[role="link"],[role="menuitem"],[role="option"],[role="slider"],[contenteditable="true"],[tabindex]:not([tabindex="-1"]),[role="alert"],[role="status"]';
export const GUIDE_LAUNCHER_COVERING_ATTRIBUTE = "data-covering";
/** The space kept around the button's box. */
const AROUND = 4;

export interface LauncherBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/**
 * Whether a box (grown by 4 px) stands on a control or a message the person can see there: every one whose box meets
 * it is hit-tested at the middle of their common part, the launcher and the guide's own layer ignored. Disabled and
 * hidden controls and visually hidden messages (a screen-reader-only status of 1 × 1 px) do not count.
 */
export function boxCoversControl(box: LauncherBox, ignore: Element | null, doc: Document = document): boolean {
	const area = { left: box.left - AROUND, top: box.top - AROUND, right: box.right + AROUND, bottom: box.bottom + AROUND };
	// Never on the navigation (the sidebar, a drawer): its list scrolls under the button, so a link clipped out of view
	// now stands under it after one scroll.
	for (const region of doc.querySelectorAll<HTMLElement>(NAVIGATION_SELECTOR)) {
		if (ignore && (region === ignore || ignore.contains(region) || region.contains(ignore))) continue;
		if (region.closest("[data-guide-layer]")) continue;
		const own = region.getBoundingClientRect();
		if (own.width === 0 || own.height === 0) continue;
		if (own.left < area.right && area.left < own.right && own.top < area.bottom && area.top < own.bottom) return true;
	}
	for (const control of doc.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)) {
		if (ignore && (control === ignore || ignore.contains(control))) continue;
		// A disabled control counts: its state (a locked switch, a Save waiting for a change) is still read.
		if (control.closest("[data-guide-layer]") || control.getAttribute("aria-hidden") === "true") continue;
		// A scroll region (`ScrollableTable`: `role="region"`, focusable for keyboard scrolling) is not a control: what can be
		// pressed inside it is checked on its own. Counted whole, every wide table at the corner hid the button (qa-guide).
		if (control.getAttribute("role") === "region") continue;
		const box = control.getBoundingClientRect();
		if (box.width <= 1 || box.height <= 1) continue;
		// A control's press area can be larger than its box (a Switch's 44 px `before:` area around its 24 px track): the
		// area is taken as at least 44 × 44 around the box's centre, and the hit test below keeps only what the control
		// really answers (the launcher stood on the "After the date" switch's press area).
		// Sampled on a 3 × 3 grid of the overlap, first of the box, then of the press area: a link wrapped over two lines
		// has gaps in its box, and one centre point could miss it (a card title at 375 px).
		for (const own of [box, pressArea(box)]) {
			const left = Math.max(own.left, area.left);
			const right = Math.min(own.right, area.right);
			const top = Math.max(own.top, area.top);
			const bottom = Math.min(own.bottom, area.bottom);
			if (left >= right || top >= bottom) continue;
			for (const fx of [0.5, 0.15, 0.85]) {
				for (const fy of [0.5, 0.15, 0.85]) {
					const under = doc.elementsFromPoint(left + fx * (right - left), top + fy * (bottom - top)).find((element) => !(ignore && (element === ignore || ignore.contains(element))) && !element.closest("[data-guide-layer]"));
					if (under && (under === control || control.contains(under))) return true;
				}
			}
		}
	}
	return false;
}

/** The distance between two looks at what stands under the button: below a line of text's height and a short word's width. */
const TEXT_GRID = { x: 10, y: 8 };

/**
 * Whether a box (grown by 4 px) stands on text the person can read there: the elements drawn under
 * it are found on a fine grid, then the lines of their own text are compared with the box, so the empty part of a
 * paragraph or a card does not count. Screen-reader-only text (1 × 1 px) and the guide's own layer do not count.
 */
export function boxCoversText(box: LauncherBox, ignore: Element | null, doc: Document = document): boolean {
	const area = { left: box.left - AROUND, top: box.top - AROUND, right: box.right + AROUND, bottom: box.bottom + AROUND };
	const seen = new Set<Element>();
	for (let y = area.top; y <= area.bottom; y += TEXT_GRID.y) {
		for (let x = area.left; x <= area.right; x += TEXT_GRID.x) {
			const under = doc.elementsFromPoint(x, y).find((element) => !(ignore && (element === ignore || ignore.contains(element))) && !element.closest("[data-guide-layer]"));
			if (!under || seen.has(under)) continue;
			seen.add(under);
			if (textMeets(under, area)) return true;
		}
	}
	return false;
}

/** Whether a line of the element's own text (not its children's), as far as its box shows it, meets the area. */
function textMeets(element: Element, area: LauncherBox): boolean {
	const shown = element.getBoundingClientRect();
	if (shown.width <= 1 || shown.height <= 1) return false;
	for (const node of element.childNodes) {
		if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) continue;
		const range = element.ownerDocument.createRange();
		range.selectNodeContents(node);
		for (const line of range.getClientRects?.() ?? []) {
			// An inline element's box is its text; a block that clips its text shows only what is inside its box.
			const left = Math.max(line.left, shown.left, area.left);
			const right = Math.min(line.right, shown.right, area.right);
			const top = Math.max(line.top, shown.top, area.top);
			const bottom = Math.min(line.bottom, shown.bottom, area.bottom);
			if (left < right && top < bottom) return true;
		}
	}
	return false;
}

/** The smallest press area a control may have (WCAG target size, the app's 44 px rule), centred on its box. */
export function pressArea(box: { left: number; right: number; top: number; bottom: number }, minimum = 44) {
	const grow = (from: number, to: number) => Math.max(0, (minimum - (to - from)) / 2);
	const x = grow(box.left, box.right);
	const y = grow(box.top, box.bottom);
	return { left: box.left - x, right: box.right + x, top: box.top - y, bottom: box.bottom + y };
}

/**
 * Keeps the button off the page's controls, messages and text. The button has one place, the bottom
 * end corner, lifted only by a bottom bar (`--bottom-bar-height`, `lib/bottom-bars.ts`); it never moves to look for
 * another one and its label depends on the width alone (CSS). When its box meets a visible control, message or line of text it stands
 * aside (`data-covering`: transparent, no pointer, still in the Tab order and drawn while it has the focus) and comes
 * back when the place is clear. Checked once per frame at most, on scroll, resize, focus and page changes; never while
 * it has the focus. Its place does not depend on the scroll position, so the same scroll position gives the same answer.
 */
export function useLauncherClearance(button: { current: HTMLElement | null }, route: string): void {
	useEffect(() => {
		const element = button.current;
		if (!element || typeof document.elementsFromPoint !== "function") return undefined;
		let frame = 0;
		const check = () => {
			frame = 0;
			if (document.activeElement === element) return;
			// Measured where it stands, without the lift's transition in flight: the place the button is going to.
			const box = element.getBoundingClientRect();
			const lift = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-bar-height")) || 0;
			const moving = element.getAnimations?.().length ?? 0;
			const bottom = window.innerHeight - Math.max(16, bottomInset(element)) - lift;
			const target = moving ? { left: box.left, right: box.right, bottom, top: bottom - box.height } : box;
			element.toggleAttribute(GUIDE_LAUNCHER_COVERING_ATTRIBUTE, boxCoversControl(target, element) || boxCoversText(target, element));
		};
		const soon = () => {
			if (frame === 0) frame = window.requestAnimationFrame(check);
		};
		soon();
		const options = { capture: true, passive: true } as const;
		window.addEventListener("scroll", soon, options);
		window.addEventListener("resize", soon, options);
		document.addEventListener("focusin", soon, true);
		document.addEventListener("focusout", soon, true);
		element.addEventListener("transitionend", soon);
		// The whole body: the route's skeleton (its own `.app-content`) is replaced when the page loads, and content that
		// arrives later (the API reference's code blocks) changes the page without a scroll. Child lists and text only (never
		// attributes: the launcher's own changes would call it again); sizes through a ResizeObserver.
		const watcher = new MutationObserver(soon);
		watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
		const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(soon);
		sizes?.observe(document.body);
		// The button's own box too: CSS alone hides it while a window or the bulk toolbar is open (`body:has(…)` in
		// globals.css), a check then reads it as 0 × 0 and clear, and nothing else tells when it comes back, over the
		// archived view's Restore (`make qa-dashboard` part audit).
		sizes?.observe(element);
		return () => {
			if (frame !== 0) window.cancelAnimationFrame(frame);
			window.removeEventListener("scroll", soon, options);
			window.removeEventListener("resize", soon, options);
			document.removeEventListener("focusin", soon, true);
			document.removeEventListener("focusout", soon, true);
			element.removeEventListener("transitionend", soon);
			watcher.disconnect();
			sizes?.disconnect();
			element.removeAttribute(GUIDE_LAUNCHER_COVERING_ATTRIBUTE);
		};
	}, [button, route]);
}

/** The button's own distance from the bottom edge (`bottom: max(1rem, env(safe-area-inset-bottom))`). */
function bottomInset(element: HTMLElement): number {
	return Number.parseFloat(getComputedStyle(element).bottom) || 16;
}
