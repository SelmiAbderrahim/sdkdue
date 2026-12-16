import { afterEach, expect, it, vi } from "vitest";

import { registerBottomBar, resetBottomBarsForTests } from "./bottom-bars";

afterEach(() => { resetBottomBarsForTests(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

const bar = (height: number, inDialog = false) => {
	const element = document.createElement("div");
	element.getBoundingClientRect = () => ({ height }) as DOMRect;
	if (inDialog) {
		const dialog = document.createElement("div");
		dialog.setAttribute("role", "dialog");
		dialog.append(element);
		document.body.append(dialog);
	} else document.body.append(element);
	return element;
};
const published = () => document.documentElement.style.getPropertyValue("--bottom-bar-height");

it("publishes the tallest page bar and removes the property when none is left", () => {
	const a = registerBottomBar(bar(64));
	const b = registerBottomBar(bar(96.4));
	expect(published()).toBe("97px");
	b.dispose();
	expect(published()).toBe("64px");
	a.dispose();
	expect(published()).toBe("");
});

it("counts a sticky bar's bottom offset, so a form footer standing on the consent bar reaches above both", () => {
	const consent = bar(56);
	const footer = bar(72);
	footer.style.bottom = "56px";
	const a = registerBottomBar(consent);
	const b = registerBottomBar(footer);
	expect(published()).toBe("128px");
	a.dispose(); footer.style.bottom = "0px"; b.measure();
	expect(published()).toBe("72px");
	b.dispose();
});

it("ignores a bar inside a dialog", () => {
	const handle = registerBottomBar(bar(80, true));
	expect(published()).toBe("");
	handle.dispose();
});
