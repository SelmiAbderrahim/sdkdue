/**
 * Heading whose lines rise out of a mask (`span.l > span.li`).
 *
 * The heading's accessible name is the full sentence (`aria-label`); the
 * visual line spans are `aria-hidden`, and a plain space separates them so
 * `textContent` (what crawlers index) still reads as one sentence.
 *
 * - `lines` given → one masked, nowrap line each. If a line overflows its box
 *   (a long translation), `data-wrap` switches the heading to normal wrapping.
 * - no `lines` → a single masked block that wraps naturally.
 * - `fit` → measures the widest line in ems and exposes it as `--fit`, so the
 *   portrait hero can size the H1 to the viewport for every locale.
 * - `reveal` → the scroll-reveal observer adds `.is-in` (sections); the hero
 *   instead animates `[data-intro=line*]` through `hero-intro`.
 *
 * @module components/public/masked-heading
 */

import { createElement, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

export function headingLines(value: unknown): string[] | undefined {
	return Array.isArray(value) && value.length > 0 && value.every((line) => typeof line === "string" && line.trim()) ? (value as string[]) : undefined;
}

export function MaskedHeading({
	as = "h2",
	text,
	lines,
	className,
	id,
	reveal = false,
	intro = false,
	fit = false,
}: {
	as?: "h1" | "h2";
	text: string;
	lines?: string[];
	className?: string;
	id?: string;
	reveal?: boolean;
	intro?: boolean;
	fit?: boolean;
}) {
	const ref = useRef<HTMLHeadingElement>(null);
	const parts = lines && lines.length > 0 ? lines : [text];
	const nowrap = parts.length > 1;

	useIsoLayoutEffect(() => {
		const el = ref.current;
		if (!el || !nowrap || typeof ResizeObserver === "undefined") return;
		const measure = () => {
			const spans = Array.from(el.querySelectorAll<HTMLElement>(".li"));
			const size = parseFloat(getComputedStyle(el).fontSize) || 1;
			if (fit) {
				// Natural width of the widest line, in ems, measured unwrapped.
				el.removeAttribute("data-wrap");
				const widest = Math.max(...spans.map((span) => span.scrollWidth));
				if (widest > 0) el.style.setProperty("--fit", (widest / size + 0.05).toFixed(3));
			}
			const overflow = Array.from(el.querySelectorAll<HTMLElement>(".l")).some((line) => line.scrollWidth > line.clientWidth + 1);
			if (overflow) el.setAttribute("data-wrap", "");
			else el.removeAttribute("data-wrap");
		};
		measure();
		const observer = new ResizeObserver(() => measure());
		observer.observe(el.parentElement ?? el);
		let cancelled = false;
		void document.fonts?.ready.then(() => { if (!cancelled) measure(); });
		return () => { cancelled = true; observer.disconnect(); };
	}, [nowrap, fit, parts.join("\n")]);

	const children: React.ReactNode[] = [];
	parts.forEach((line, i) => {
		if (i > 0) children.push(" ");
		children.push(
			<span key={i} className="l" aria-hidden>
				<span className="li" style={{ ["--i" as string]: i }} data-intro={intro ? `line${i + 1}` : undefined}>
					{line}
				</span>
			</span>,
		);
	});

	return createElement(
		as,
		{
			ref,
			id,
			"aria-label": text,
			className: cn("pp-mask", as === "h1" ? "pp-h1" : "pp-h2", className),
			...(reveal ? { "data-reveal-mask": "" } : {}),
		},
		children,
	);
}
