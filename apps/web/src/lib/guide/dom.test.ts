import { afterEach, describe, expect, it, vi } from "vitest";
import { isToastInteraction } from "@/lib/toast-interaction";
import { chromeBoxes, closeTopWindowForPerson, coveredTargets, findTarget, observeTargets, pageIsArriving, presentTargets, selectTargetForPerson, topWindow, valueHolds, valueHoldsNow, windowTargets } from "./dom";
import { target } from "@/test/guide-fixtures/targets";

vi.mock("@/lib/guide/targets", async (original) => (await import("@/test/guide-fixtures/targets")).mockTargets(await original()));

afterEach(() => {
	document.body.innerHTML = "";
});

const html = (markup: string) => {
	document.body.innerHTML = markup;
};

describe("the guide's view of the page", () => {
	it("sees the page's targets, and none of its own layer, hidden or closing parts", () => {
		html(`
			<main id="app-main">
				<button data-guide="items.add">Add</button>
				<div data-guide="items.list" hidden></div>
				<div data-guide-layer><button data-guide="nav.portfolio">x</button></div>
			</main>
			<div role="dialog" data-state="closed"><input data-guide="item-form.url" /></div>`);
		expect([...presentTargets()]).toEqual(["items.add"]);
		expect(topWindow()).toBeNull();
	});

	it("reads the page behind an open dialog as covered, the dialog and its popups as present", () => {
		html(`
			<main><button data-guide="items.add">Add</button></main>
			<div role="dialog" data-state="open"><input data-guide="item-form.url" /></div>
			<div data-radix-popper-content-wrapper><div role="listbox"><button data-guide="item-form.advanced">x</button></div></div>`);
		const present = presentTargets();
		expect([...present].sort()).toEqual(["item-form.advanced", "item-form.url"]);
		expect([...coveredTargets()]).toEqual(["items.add"]);
		expect([...windowTargets(present)]).toEqual(["item-form.url"]);
		expect(findTarget(target("items.add"))).toBeNull();
	});

	it("takes the first shown element when a control is drawn twice", () => {
		html(`<div data-guide="items.list" style="display:none" id="a"></div><div data-guide="items.list" id="b"></div>`);
		expect(findTarget(target("items.list"))?.id).toBe("b");
	});

	it("knows the page is arriving from its skeletons and busy regions, not from a busy select", () => {
		html(`<button aria-busy="true"></button>`);
		expect(pageIsArriving()).toBe(false);
		html(`<div data-skeleton></div>`);
		expect(pageIsArriving()).toBe(true);
		html(`<div role="status" aria-busy="true" data-route-skeleton="list"></div>`);
		expect(pageIsArriving()).toBe(true);
	});
});

describe("values", () => {
	it("reads a filled field, a checked switch and a chosen select", () => {
		html(`<div id="f"><input value="  " /></div><button role="switch" id="s" data-state="checked"></button><div id="c"><button role="combobox" data-placeholder>Choose</button></div>`);
		const field = document.getElementById("f")!;
		expect(valueHoldsNow("filled", field)).toBe(false);
		(field.querySelector("input") as HTMLInputElement).value = "https://example.com";
		expect(valueHoldsNow("filled", field)).toBe(true);
		expect(valueHoldsNow("checked", document.getElementById("s")!)).toBe(true);
		const choice = document.getElementById("c")!;
		expect(valueHoldsNow("chosen", choice)).toBe(false);
		choice.querySelector("button")!.removeAttribute("data-placeholder");
		expect(valueHoldsNow("chosen", choice)).toBe(true);
	});

	it("ends a filled step only when the focus leaves the field group with text in it", () => {
		html(`<div id="g"><input id="a" value="x" /><input id="b" /></div><button id="out"></button>`);
		const group = document.getElementById("g")!;
		const a = document.getElementById("a")!;
		expect(valueHolds("filled", group, new FocusEvent("focusout", { relatedTarget: document.getElementById("b") }))).toBe(false);
		const leave = new FocusEvent("focusout", { relatedTarget: document.getElementById("out") });
		Object.defineProperty(leave, "target", { value: a });
		expect(valueHolds("filled", group, leave)).toBe(true);
	});

	it("leaves a filled step to the card's own button when the focus goes to the card", () => {
		html(`<div id="g"><input id="a" value="x" /></div><div data-guide-layer=""><div data-guide-card="step"><button id="next">Next</button></div></div>`);
		const group = document.getElementById("g")!;
		const toCard = new FocusEvent("focusout", { relatedTarget: document.getElementById("next") });
		Object.defineProperty(toCard, "target", { value: document.getElementById("a") });
		expect(valueHolds("filled", group, toCard)).toBe(false);
	});
});

describe("Do it for me", () => {
	it("acts on navigation and opening targets only, never on a field or a commit", () => {
		html(`<button data-guide="items.add">Add</button><input data-guide="item-form.url" /><button data-guide="item-form.submit">Create</button>`);
		const clicks = vi.fn();
		document.body.addEventListener("click", (event) => clicks((event.target as Element).getAttribute("data-guide")));
		expect(selectTargetForPerson(target("item-form.submit"))).toBe(false);
		expect(selectTargetForPerson(target("item-form.url"))).toBe(false);
		expect(selectTargetForPerson(target("items.add"))).toBe(true);
		expect(clicks.mock.calls).toEqual([["items.add"]]);
	});

	it("closes the top sheet with its own close button, never a question in an alert dialog", () => {
		html(`<div role="dialog" data-state="open"><button data-overlay-close>Close</button></div>`);
		const closes = vi.fn();
		document.querySelector("[data-overlay-close]")!.addEventListener("click", closes);
		expect(closeTopWindowForPerson()).toBe(true);
		expect(closes).toHaveBeenCalledTimes(1);
		html(`<div role="alertdialog" data-state="open"><button data-overlay-close>Close</button></div>`);
		expect(closeTopWindowForPerson()).toBe(false);
		html("");
		expect(closeTopWindowForPerson()).toBe(false);
	});
});

describe("living with Radix dialogs", () => {
	it("treats a press on the guide's layer like a press on a toast: the dialog under it stays open", () => {
		html(`<div data-guide-layer><button id="next">Next</button><div id="band"></div></div><button id="page">x</button>`);
		const event = (id: string) => {
			const press = new Event("pointerdown");
			Object.defineProperty(press, "target", { value: document.getElementById(id) });
			return press;
		};
		expect(isToastInteraction(event("next"))).toBe(true);
		expect(isToastInteraction(event("band"))).toBe(true);
		expect(isToastInteraction(event("page"))).toBe(false);
	});

	it("observes the values asked for, and only those", () => {
		html(`<div role="dialog" data-state="open"><div data-guide="item-form.url"><input value="https://example.com" /></div><div data-guide="item-form.name"><input value="Shop" /></div></div>`);
		const seen = observeTargets([{ target: target("item-form.url"), valid: "filled" }]);
		expect([...seen.holding]).toEqual(["item-form.url"]);
		expect(seen.inWindow.has(target("item-form.name"))).toBe(true);
	});
});

describe("side effects the guide leaves", () => {
	it("closes a tooltip its own focus move opened", async () => {
		const { focusQuietly } = await import("./dom");
		const trigger = document.createElement("button");
		trigger.setAttribute("data-state", "delayed-open");
		const keys: string[] = [];
		trigger.addEventListener("keydown", (event) => keys.push(event.key));
		document.body.append(trigger);
		focusQuietly(trigger);
		expect(document.activeElement).toBe(trigger);
		expect(keys).toEqual(["Escape"]);
		trigger.setAttribute("data-state", "closed");
		focusQuietly(trigger);
		expect(keys).toEqual(["Escape"]);
		trigger.remove();
	});

	it("gives back a scroll it made in the sidebar", async () => {
		const { bringIntoView } = await import("./dom");
		const aside = document.createElement("aside");
		aside.style.position = "fixed";
		const list = document.createElement("nav");
		list.style.overflowY = "auto";
		Object.defineProperty(list, "scrollHeight", { value: 900 });
		Object.defineProperty(list, "clientHeight", { value: 300 });
		const item = document.createElement("a");
		list.append(item);
		aside.append(list);
		document.body.append(aside);
		list.getBoundingClientRect = () => ({ top: 0, bottom: 300, left: 0, right: 200, width: 200, height: 300, x: 0, y: 0, toJSON: () => ({}) });
		item.getBoundingClientRect = () => ({ top: 700, bottom: 744, left: 0, right: 200, width: 200, height: 44, x: 0, y: 700, toJSON: () => ({}) });
		list.scrollTop = 0;
		const undo = bringIntoView(item, 0, { layout: true });
		expect(list.scrollTop).toBeGreaterThan(0);
		undo();
		expect(list.scrollTop).toBe(0);
		aside.remove();
	});
});

describe("fixed chrome", () => {
	it("counts the desktop sidebar, except for a step whose target is in it", () => {
		html(`<header data-app-header>h</header><aside class="app-sidebar"><a data-guide="nav.portfolio" href="/dashboard">M</a></aside><main><div data-guide="items.counters">c</div></main>`);
		const box = (element: Element, top: number) => vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ left: 0, top, right: 240, bottom: top + 500, width: 240, height: 500, x: 0, y: top, toJSON: () => ({}) } as DOMRect);
		box(document.querySelector("header")!, 0);
		box(document.querySelector("aside")!, 56);
		const page = chromeBoxes(document.querySelector('[data-guide="items.counters"]'));
		expect(page).toHaveLength(2);
		const ownLink = chromeBoxes(document.querySelector('[data-guide="nav.portfolio"]'));
		expect(ownLink).toHaveLength(1);
	});
	it("leaves out the sidebar and the bulk toolbar under an open window (they cannot be pressed there)", () => {
		html(`<header data-app-header>h</header><aside class="app-sidebar">nav</aside><div data-bulk-toolbar>bulk</div><div role="dialog" data-state="open"><div class="dialog-header">t</div><div data-guide="share.link">l</div></div>`);
		const box = (element: Element, top: number) => vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ left: 0, top, right: 240, bottom: top + 40, width: 240, height: 40, x: 0, y: top, toJSON: () => ({}) } as DOMRect);
		for (const [index, element] of [...document.querySelectorAll("header, aside, [data-bulk-toolbar], .dialog-header")].entries()) box(element, index * 50);
		// The app header and the window's own header only.
		expect(chromeBoxes(document.querySelector('[data-guide="share.link"]'))).toHaveLength(2);
	});
	it("keeps a window footer's controls clear, not its whole bar", () => {
		html(`<header data-app-header>h</header><div role="dialog" data-state="open"><div class="dialog-header">t</div><div data-guide="share.link">l</div><div class="dialog-footer"><span>note</span><button type="button">Done</button></div></div>`);
		const box = (element: Element, left: number, top: number, width: number) => vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ left, top, right: left + width, bottom: top + 44, width, height: 44, x: left, y: top, toJSON: () => ({}) } as DOMRect);
		box(document.querySelector("header")!, 0, 0, 1000);
		box(document.querySelector(".dialog-header")!, 300, 50, 480);
		box(document.querySelector(".dialog-footer")!, 300, 320, 480);
		box(document.querySelector(".dialog-footer button")!, 690, 320, 70);
		const boxes = chromeBoxes(document.querySelector('[data-guide="share.link"]'));
		expect(boxes).toHaveLength(3);
		expect(boxes.at(-1)).toMatchObject({ x: 690, width: 70 });
	});
});
