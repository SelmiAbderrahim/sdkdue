import { useLayoutEffect, useState, type ReactNode } from "react";

/**
 * What a control is, whichever copy of the page it belongs to. No id: `useId` gives each copy its own. Text only for a
 * control in the Tab order: `<main>` holds the whole page, whose counted days may differ from the prerendered ones.
 */
const identity = (node: HTMLElement) => [node.getAttribute("href"), node.getAttribute("aria-label"), node.tabIndex < 0 || node.textContent].join();

/** Remembers the focused control of a prerendered page (and its open menu); the answer finds it again in the new copy. */
function holdFocus(): (() => void) | undefined {
	const root = document.getElementById("root");
	if (!root || !document.documentElement.hasAttribute("data-prerendered")) return;
	const active = document.activeElement as HTMLElement;
	const name = identity(active);
	const twins = () => [...root.querySelectorAll<HTMLElement>(active.tagName)].filter(node => identity(node) === name);
	const place = twins().indexOf(active);
	const open = active.closest("details")?.open;
	const top = window.scrollY;
	return () => {
		const twin = document.activeElement === document.body && twins()[place];
		if (!twin) return;
		const menu = open && twin.closest("details");
		if (menu) menu.open = true;
		twin.focus({ preventScroll: true });
		// The router's first render has just scrolled to the top: the focused control stays in view.
		window.scrollTo({ top, behavior: "instant" });
	};
}

/**
 * Keeps the keyboard's place when a prerendered page is replaced by the app's own copy: React removes the static
 * nodes, the focused one included, and the browser would drop the focus to the page body. It is read in the render that
 * commits the new copy and given back in the same task, before paint. Mounted under the session boundary, it does the same
 * when a signed-in person's page is mounted again.
 */
export function KeepFocus({ children }: { children: ReactNode }) {
	const [restore] = useState(holdFocus);
	useLayoutEffect(() => restore?.(), [restore]);
	return <>{children}</>;
}
