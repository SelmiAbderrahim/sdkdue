/**
 * One IntersectionObserver for every reveal on a public page.
 *
 * Elements opt in with `data-reveal` (fade + rise), `data-reveal-mask` (masked
 * heading lines), or the `.pp-rail` / `.pp-draw` / `.pp-steps` classes. Each
 * gets `.is-in` once, staggered 60 ms within a batch. Content is only hidden
 * by CSS under `html.js-reveal`, which this hook sets after the app has
 * painted, and only when motion is allowed: everything already on screen is
 * marked `.is-in` first, so the prerendered page is never hidden or blanked
 * while scripts load, and only content below the fold reveals on scroll.
 *
 * @module components/public/use-public-reveal
 */

import { useEffect, type RefObject } from "react";

const SELECTOR = "[data-reveal],[data-reveal-mask],.pp-rail,.pp-draw,.pp-steps";

export function usePublicReveal(rootRef: RefObject<HTMLElement>): void {
	useEffect(() => {
		const root = rootRef.current;
		const html = document.documentElement;
		const motion = typeof IntersectionObserver !== "undefined" && typeof root?.animate === "function" && typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (!root || !motion) return;
		// Reached and visible content stays as painted; only what is still below
		// the fold is held back for the reveal.
		const fold = window.innerHeight * 0.92;
		const targets = Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) => {
			if (el.getBoundingClientRect().top >= fold) return true;
			el.classList.add("is-in");
			return false;
		});
		html.classList.add("js-reveal");
		const observer = new IntersectionObserver(
			(entries) => {
				let order = 0;
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const el = entry.target as HTMLElement;
					el.style.setProperty("--reveal-delay", `${Math.min(order++, 6) * 60}ms`);
					el.classList.add("is-in");
					observer.unobserve(el);
				}
			},
			{ rootMargin: "0px 0px -8% 0px", threshold: 0 },
		);
		for (const el of targets) observer.observe(el);
		return () => observer.disconnect();
	}, [rootRef]);
}
