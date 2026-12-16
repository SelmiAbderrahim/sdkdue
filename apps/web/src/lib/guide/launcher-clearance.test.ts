// The "Guide me" button has one place and never stands on a control
// or a message of the page (it stands aside instead of moving).
import { afterEach, expect, it } from "vitest";
import { boxCoversControl, boxCoversText } from "./launcher-zone";
import * as zone from "./launcher-zone";

afterEach(() => { document.body.innerHTML = ""; });

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) });

/** A page whose hit test answers with the topmost element drawn at a point, from the boxes given. */
function page(...elements: { element: HTMLElement; box: [number, number, number, number] }[]) {
	for (const { element, box } of elements) {
		document.body.append(element);
		element.getBoundingClientRect = rect(...box);
	}
	return {
		elementsFromPoint: (x: number, y: number) => elements.filter(({ box: [l, t, w, h] }) => x >= l && x <= l + w && y >= t && y <= t + h).map(({ element }) => element).reverse(),
		querySelectorAll: (selector: string) => document.querySelectorAll(selector),
	} as unknown as Document;
}

const launcherBox = { left: 900, top: 700, right: 1000, bottom: 744 };

it("counts plain text apart from controls", () => {
	const text = document.createElement("p");
	expect(boxCoversControl(launcherBox, null, page({ element: text, box: [0, 0, 1000, 800] }))).toBe(false);
});

// The button lay over the CSV preview's rows and over paragraphs.
it("covers a line of text, not the empty part of its paragraph, and no screen-reader-only text", () => {
	const lines = [rect(600, 690, 420, 20)()];
	const original = Range.prototype.getClientRects;
	Range.prototype.getClientRects = () => lines as unknown as DOMRectList;
	try {
		const text = Object.assign(document.createElement("p"), { textContent: "Row 12: the package name is missing." });
		const over = page({ element: text, box: [600, 690, 600, 100] });
		expect(boxCoversText(launcherBox, null, over)).toBe(true);
		// The line ends before the button: its paragraph's box still reaches under it.
		lines[0] = rect(600, 690, 280, 20)();
		expect(boxCoversText(launcherBox, null, over)).toBe(false);
		// Clipped by its own box (a truncated cell).
		lines[0] = rect(600, 690, 420, 20)();
		text.getBoundingClientRect = rect(600, 690, 280, 20);
		expect(boxCoversText(launcherBox, null, over)).toBe(false);
		document.body.innerHTML = "";
		const hidden = Object.assign(document.createElement("span"), { textContent: "Opens in a new tab" });
		expect(boxCoversText(launcherBox, null, page({ element: hidden, box: [896, 696, 1, 1] }))).toBe(false);
		document.body.innerHTML = "";
		const blank = Object.assign(document.createElement("div"), { textContent: "  " });
		expect(boxCoversText(launcherBox, null, page({ element: blank, box: [0, 0, 1280, 800] }))).toBe(false);
	} finally {
		Range.prototype.getClientRects = original;
	}
});

it("covers a field, a switch or a sticky footer's button, even at one corner of its box", () => {
	for (const make of [() => document.createElement("input"), () => document.createElement("button"), () => Object.assign(document.createElement("span"), { role: "switch" })]) {
		const control = make();
		if (control.tagName === "SPAN") control.setAttribute("role", "switch");
		expect(boxCoversControl(launcherBox, null, page({ element: control, box: [995, 740, 40, 30] }))).toBe(true);
		document.body.innerHTML = "";
	}
});

it("covers a disabled control too: its state and the lock beside it are still read", () => {
	const off = Object.assign(document.createElement("button"), { disabled: true });
	off.setAttribute("role", "switch");
	expect(boxCoversControl(launcherBox, null, page({ element: off, box: [995, 740, 40, 30] }))).toBe(true);
});

it("does not count a focusable scroll region, only the controls inside it", () => {
	const region = document.createElement("div");
	region.setAttribute("role", "region");
	region.tabIndex = 0;
	const cell = document.createElement("span");
	region.append(cell);
	expect(boxCoversControl(launcherBox, null, page({ element: region, box: [600, 400, 680, 400] }))).toBe(false);
	const link = Object.assign(document.createElement("a"), { href: "/dashboard/listings/1" });
	region.append(link);
	link.getBoundingClientRect = rect(995, 740, 40, 30);
	const doc = page({ element: region, box: [600, 400, 680, 400] }, { element: link, box: [995, 740, 40, 30] });
	expect(boxCoversControl(launcherBox, null, doc)).toBe(true);
});

it("ignores a control hidden under something else, and the guide's own layer", () => {
	const under = document.createElement("button");
	const cover = document.createElement("div");
	const layer = document.createElement("div");
	layer.setAttribute("data-guide-layer", "");
	const inLayer = document.createElement("button");
	layer.append(inLayer);
	const doc = page({ element: under, box: [950, 700, 50, 44] }, { element: cover, box: [940, 690, 80, 80] }, { element: layer, box: [0, 0, 1, 1] });
	inLayer.getBoundingClientRect = rect(900, 700, 100, 44);
	expect(boxCoversControl(launcherBox, null, doc)).toBe(false);
});

it("covers an alert or a status message, never a screen-reader-only one", () => {
	const alert = document.createElement("div");
	alert.setAttribute("role", "alert");
	expect(boxCoversControl(launcherBox, null, page({ element: alert, box: [600, 690, 420, 80] }))).toBe(true);
	document.body.innerHTML = "";
	const hidden = document.createElement("p");
	hidden.setAttribute("role", "status");
	expect(boxCoversControl(launcherBox, null, page({ element: hidden, box: [950, 720, 1, 1] }))).toBe(false);
});

it("has no other place to move to: no start-edge, icon-only or stepped variants", () => {
	expect("clearLauncherPlace" in zone).toBe(false);
	expect("GUIDE_LAUNCHER_COMPACT_ATTRIBUTE" in zone).toBe(false);
	expect("GUIDE_LAUNCHER_SIDE_ATTRIBUTE" in zone).toBe(false);
	expect("GUIDE_LAUNCHER_LIFT_PROPERTY" in zone).toBe(false);
});

it("never stands on the navigation, even where its links are scrolled out of view", () => {
	const sidebar = document.createElement("aside");
	const text = document.createElement("p");
	const doc = page({ element: sidebar, box: [0, 56, 224, 744] }, { element: text, box: [224, 56, 776, 744] });
	expect(boxCoversControl({ left: 16, top: 540, right: 116, bottom: 584 }, null, doc)).toBe(true);
	expect(boxCoversControl(launcherBox, null, doc)).toBe(false);
});

it("keeps one place in CSS: lifted only by bottom bars, a 150 ms transform, none under reduced motion, toasts above it", async () => {
	const { readFileSync } = await import("node:fs");
	const { resolve } = await import("node:path");
	const css = readFileSync(resolve(process.cwd(), "src/styles/globals.css"), "utf8");
	const rule = css.match(/\[data-guide-launcher\] \{ bottom:[^}]*\}/)?.[0] ?? "";
	expect(rule).toContain("translateY(calc(-1 * var(--bottom-bar-height, 0px)))");
	expect(rule).toContain("transition: transform 150ms, opacity 150ms");
	expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s+[^}]*\[data-guide-launcher\][^}]*\{ transition: none !important; \}/);
	expect(css).not.toMatch(/data-guide-launcher\]\[data-(compact|side)/);
	expect(css).toContain("calc(var(--bottom-bar-height, 0px) + var(--guide-launcher-height, 44px) + 2.5rem)");
	// The last row of a page ends at least 8 px above the button, with a safe-area inset too.
	expect(css).toContain("html[data-guide-launcher-zone] .app-content { padding-bottom: calc(max(1rem, env(safe-area-inset-bottom)) + var(--guide-launcher-height, 44px) + 0.5rem); }");
});

// The "After the date" switch's 24 px track stood 8 px above the button, but its
// 44 px press area (`before:`) reached under it, and the button stayed on it.
it("covers a switch whose press area, not its track, reaches under the button", () => {
	const control = document.createElement("button");
	control.setAttribute("role", "switch");
	document.body.append(control);
	// Track 44 × 24 ending 8 px above the button's area (launcher box grown by nothing here); press area 44 × 44 around it.
	const track = { left: 950, top: 668, right: 994, bottom: 692 };
	control.getBoundingClientRect = rect(track.left, track.top, 44, 24);
	const area = { left: track.left, top: track.top - 10, right: track.right, bottom: track.bottom + 10 };
	const doc = {
		elementsFromPoint: (x: number, y: number) => (x >= area.left && x <= area.right && y >= area.top && y <= area.bottom ? [control] : []),
		querySelectorAll: (selector: string) => document.querySelectorAll(selector),
	} as unknown as Document;
	expect(boxCoversControl({ left: 900, top: 696, right: 1000, bottom: 740 }, null, doc)).toBe(true);
	// Without anything answering there (a plain small control with no larger press area), nothing is counted.
	const none = { ...doc, elementsFromPoint: () => [] } as unknown as Document;
	expect(boxCoversControl({ left: 900, top: 696, right: 1000, bottom: 740 }, null, none)).toBe(false);
});

it("grows a press area to at least 44 × 44 around its centre and never shrinks one", () => {
	expect(zone.pressArea({ left: 10, top: 10, right: 54, bottom: 34 })).toEqual({ left: 10, top: 0, right: 54, bottom: 44 });
	expect(zone.pressArea({ left: 0, top: 0, right: 100, bottom: 60 })).toEqual({ left: 0, top: 0, right: 100, bottom: 60 });
});

// A card title link wrapped over two lines; the centre of its overlap with the
// button fell in the gap between the lines, so the button stayed on the link.
it("finds a wrapped link whose overlap with the button is not under its centre", () => {
	const link = document.createElement("a");
	link.href = "/dashboard/listings/1";
	document.body.append(link);
	link.getBoundingClientRect = rect(880, 690, 120, 60);
	// The link's text is only on the top 12 px and the bottom 12 px of its box.
	const doc = {
		elementsFromPoint: (x: number, y: number) => (x >= 880 && x <= 1000 && ((y >= 690 && y <= 702) || (y >= 738 && y <= 750)) ? [link] : []),
		querySelectorAll: (selector: string) => document.querySelectorAll(selector),
	} as unknown as Document;
	expect(boxCoversControl({ left: 900, top: 700, right: 1000, bottom: 744 }, null, doc)).toBe(true);
});

// CSS alone hides the button while a window or the bulk toolbar is open; when it comes back nothing
// but its own box changes, so the clearance check watches that box too.
it("watches the button's own box, which CSS hides and shows without any other change", async () => {
	const { renderHook } = await import("@testing-library/react");
	const observed: Element[] = [];
	const original = globalThis.ResizeObserver;
	globalThis.ResizeObserver = class {
		constructor(_callback: ResizeObserverCallback) {}
		observe(target: Element) { observed.push(target); }
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
	const button = document.createElement("button");
	button.setAttribute("data-guide-launcher", "");
	document.body.append(button);
	const hadPoint = typeof document.elementsFromPoint === "function";
	if (!hadPoint) document.elementsFromPoint = () => [];
	try {
		const { unmount } = renderHook(() => zone.useLauncherClearance({ current: button }, "/dashboard"));
		expect(observed).toContain(button);
		expect(observed).toContain(document.body);
		unmount();
	} finally {
		globalThis.ResizeObserver = original;
		if (!hadPoint) delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
		button.remove();
	}
});
