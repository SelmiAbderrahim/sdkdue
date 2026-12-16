/**
 * Once-per-load hero entrance (Web Animations API, no dependencies).
 *
 * The pre-paint script in `index.html` sets `html[data-intro=pending]` only when
 * `element.animate` + `matchMedia` exist and reduced motion is off; CSS then
 * holds every `[data-intro]` element in its start state (it also removes the
 * flag after 3.5 s as a failsafe). This module starts the entrance after the
 * fonts (capped at 900 ms), runs every animation
 * with `fill: "both"`, then cancels them and marks `html[data-intro=done]`.
 * Nothing here blocks interaction: elements are only transformed/faded.
 *
 * @module components/public/hero-intro
 */

const QUINT = "cubic-bezier(.22,1,.36,1)";
const EXPO = "cubic-bezier(.16,1,.3,1)";
const SWEEP = "cubic-bezier(.7,0,.2,1)";

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Run the entrance for `root` (a `.pp-page-hero`). `scale`
 * compresses every delay and duration (the page hero uses 0.7).
 */
export function runHeroIntro(root: HTMLElement, scale = 1): void {
	const html = document.documentElement;
	if (html.dataset.intro !== "pending") return;
	if (typeof root.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
		delete html.dataset.intro;
		return;
	}

	let started = false;
	const start = () => {
		if (started || html.dataset.intro !== "pending") return;
		started = true;
		const all = (name: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-intro="${name}"]`));
		const mark = all("mark")[0];
		const k = Math.min(1, Math.max(0.65, (mark?.getBoundingClientRect().height ?? 23.5) / 23.5));
		const animations: Animation[] = [];
		const play = (el: Element | undefined, frames: Keyframe[], at: number, duration: number, easing: string) => {
			if (!el) return;
			animations.push(el.animate(frames, { delay: at * scale, duration: duration * scale, easing, fill: "both" }));
		};
		const rise = (px: number): Keyframe[] => [
			{ opacity: 0, transform: `translateY(${px * k}px)` },
			{ opacity: 1, transform: "none" },
		];

		play(mark, rise(-6), 60, 900, QUINT);
		for (const rule of all("rule")) play(rule, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 180, 1000, SWEEP);
		const nav = all("nav");
		const centre = nav.length % 2 === 1 ? Math.floor(nav.length / 2) : -1;
		nav.forEach((link, i) => play(link, rise(-4), i === centre ? 420 : 490, 700, QUINT));
		for (const aux of all("aux")) play(aux, [{ opacity: 0 }, { opacity: 1 }], 520, 700, QUINT);
		for (const eyebrow of all("eyebrow")) play(eyebrow, rise(6), 140, 700, QUINT);
		for (let line = 1; line <= 4; line++) {
			for (const el of all(`line${line}`)) {
				play(el, [{ transform: "translateY(104%)" }, { transform: "none" }], 200 + (line - 1) * 90, 1100, EXPO);
			}
		}
		for (const sub of all("sub")) play(sub, rise(10), 700, 850, QUINT);
		for (const cta of all("cta")) {
			play(cta, [
				{ opacity: 0, transform: `translateY(${12 * k}px) scale(.975)` },
				{ opacity: 1, transform: "none" },
			], 860, 900, EXPO);
		}
		for (const link of all("link")) play(link, rise(6), 1040, 700, QUINT);
		for (const arrow of all("arrow")) {
			play(arrow, [{ opacity: 0, transform: `translateX(${-5 * k}px)` }, { opacity: 1, transform: "none" }], 1120, 820, EXPO);
		}
		for (const micro of all("micro")) play(micro, [{ opacity: 0 }, { opacity: 1 }], 1120, 700, QUINT);

		// The animations now hold the start state (fill: both); drop the CSS one.
		html.dataset.intro = "running";

		void Promise.all(animations.map((animation) => animation.finished)).then(
			() => {
				for (const animation of animations) animation.cancel();
				// Drop leftover compositor layers with one reflow — only when it
				// cannot move focus or the scroll position.
				if (!root.contains(document.activeElement) && window.scrollY === 0) {
					root.style.display = "none";
					void root.offsetHeight;
					root.style.display = "";
				}
				html.dataset.intro = "done";
			},
			() => {
				html.dataset.intro = "done";
			},
		);
	};

	const fonts = document.fonts?.ready.then(() => undefined) ?? Promise.resolve();
	void Promise.race([fonts, delay(900)]).then(start);
}
