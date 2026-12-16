import { readFileSync } from "node:fs";
import { act } from "@testing-library/react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageLinks } from "@/components/ui/language-links";
import { KeepFocus } from "./keep-focus";

// The hand-over of a prerendered page: `createRoot` removes the static nodes, the focused one included (main.tsx).
const page = (id: string, account = "Sign in") => <div>
	<a href="#main">Skip to content</a>
	<LanguageLinks label="Language" current="en" links={[{ code: "en", label: "English", href: "/" }, { code: "de", label: "Deutsch", href: "/?lng=de" }]} />
	<a href="/account">{account}</a>
	<button type="button" id={id}>Menu</button>
	<main id="main" tabIndex={-1}><p>{id} days left</p><label htmlFor={`${id}-name`}>App</label><input id={`${id}-name`} /><a href="/guide">Guide</a></main>
	<footer><a href="/guide">Guide</a></footer>
</div>;
const STATIC = '<div><a href="#main">Skip to content</a><details><summary aria-label="Language">English</summary><a href="/">English</a><a href="/?lng=de">Deutsch</a></details><a href="/account">Sign in</a><button type="button" id=":R1:">Menu</button><main id="main" tabindex="-1"><p>90 days left</p><label for="R1-name">App</label><input id="R1-name"><a href="/guide">Guide</a></main><footer><a href="/guide">Guide</a></footer></div>';

let root: Root | undefined;
const container = () => document.getElementById("root") as HTMLElement;
const pick = (selector: string) => document.querySelector(selector) as HTMLElement;
const handOver = (children: ReactNode, key = "anonymous") => act(() => { root ??= createRoot(container()); root.render(<KeepFocus key={key}>{children}</KeepFocus>); });

beforeEach(() => {
	vi.stubGlobal("scrollTo", vi.fn());
	vi.stubGlobal("scrollY", 640);
	document.documentElement.setAttribute("data-prerendered", "");
	document.body.innerHTML = `<div id="root">${STATIC}</div><div id="outside"><button type="button">Outside</button></div>`;
});
afterEach(() => {
	act(() => root?.unmount());
	vi.unstubAllGlobals();
	root = undefined;
	document.body.innerHTML = "";
	document.documentElement.removeAttribute("data-prerendered");
});

describe("focus through the hand-over of a prerendered page", () => {
	it.each(['a[href="#main"]', "summary", "button", "main", "input", "main a", "footer a"])("stays on %s", selector => {
		const before = pick(selector);
		before.focus();
		const focus = vi.spyOn(HTMLElement.prototype, "focus");
		handOver(page(":r1:"));
		expect(before.isConnected).toBe(false);
		expect(document.activeElement).toBe(pick(selector));
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 640, behavior: "instant" });
		focus.mockRestore();
	});

	it("keeps an open menu open, with the focus inside it", () => {
		(pick("details") as HTMLDetailsElement).open = true;
		pick("details a").focus();
		handOver(page(":r1:"));
		expect((pick("details") as HTMLDetailsElement).open).toBe(true);
		expect(document.activeElement).toBe(pick("details a"));
	});

	it("also holds when the signed-in page is mounted again", () => {
		handOver(page(":r1:"));
		pick("footer a").focus();
		handOver(page(":r2:", "Dashboard"), "owner");
		expect(document.activeElement).toBe(pick("footer a"));
	});

	it("takes no focus: none before, a control outside the root, or a control the new page lacks", () => {
		handOver(page(":r1:"));
		expect(document.activeElement).toBe(document.body);
		expect(window.scrollTo).not.toHaveBeenCalled();
		pick("#outside button").focus();
		handOver(page(":r2:"), "second");
		expect(document.activeElement).toBe(pick("#outside button"));
		pick('a[href="/account"]').focus();
		handOver(page(":r3:", "Dashboard"), "third");
		expect(document.activeElement).toBe(document.body);
	});

	it("leaves app shells alone", () => {
		document.documentElement.removeAttribute("data-prerendered");
		pick("footer a").focus();
		handOver(page(":r1:"));
		expect(document.activeElement).toBe(document.body);
	});

	it("wraps the router under the session boundary", () => {
		expect(readFileSync("src/main.tsx", "utf8")).toContain("<SessionQueryBoundary><KeepFocus><RouterProvider router={router} /></KeepFocus></SessionQueryBoundary>");
	});
});
