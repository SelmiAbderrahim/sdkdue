/**
 * The navigation's only scrolling element (`[data-sidebar-scroll]`).
 *
 * - When the list is taller than its room, a static hairline marks each side that has more content
 *   (`data-more-above`, `data-more-below`); nothing animates. The hairlines are inline styles
 *   (`edgeStyle`), not stylesheet rules, so they cost nothing in the first-load CSS budget.
 * - The current page's link is brought into view only when it is not fully visible, by the least distance
 *   (`block: "nearest"` behaviour on this element alone), so the first heading is never hidden when the list fits.
 *
 * @module components/ui/sidebar-scroll
 */

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** The least scroll that shows `item` whole inside `frame`; null when it already is. */
export function nearestScrollTop(frame: { top: number; bottom: number; scrollTop: number }, item: { top: number; bottom: number }): number | null {
	if (item.top >= frame.top && item.bottom <= frame.bottom) return null;
	if (item.top < frame.top) return frame.scrollTop - (frame.top - item.top);
	return frame.scrollTop + Math.min(item.bottom - frame.bottom, item.top - frame.top);
}

const HAIRLINE = "hsl(var(--input))";

/** An inset `--input` hairline on each side that has more links (the collapsed rail keeps hiding its scrollbar). */
export function edgeStyle(edges: { above: boolean; below: boolean }): CSSProperties {
	const shadows = [edges.above && `inset 0 1px 0 ${HAIRLINE}`, edges.below && `inset 0 -1px 0 ${HAIRLINE}`].filter(Boolean);
	return shadows.length ? { boxShadow: shadows.join(", ") } : {};
}

export function SidebarScroll({ active, children }: { active: string; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState({ above: false, below: false });
	const measure = useCallback(() => {
		const element = ref.current;
		if (!element) return;
		const above = element.scrollTop > 1;
		const below = element.scrollTop + element.clientHeight < element.scrollHeight - 1;
		setEdges((previous) => (previous.above === above && previous.below === below ? previous : { above, below }));
	}, []);

	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const link = element.querySelector<HTMLElement>('[aria-current="page"]');
		if (link) {
			const frame = element.getBoundingClientRect();
			const box = link.getBoundingClientRect();
			const next = nearestScrollTop({ top: frame.top, bottom: frame.bottom, scrollTop: element.scrollTop }, { top: box.top, bottom: box.bottom });
			if (next !== null) element.scrollTop = next;
		}
		measure();
	}, [active, measure]);

	useLayoutEffect(() => {
		const element = ref.current;
		if (!element || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		if (element.firstElementChild) observer.observe(element.firstElementChild);
		return () => observer.disconnect();
	}, [measure]);

	return (
		<div ref={ref} data-sidebar-scroll data-more-above={edges.above || undefined} data-more-below={edges.below || undefined} onScroll={measure} style={edgeStyle(edges)} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 pe-3">
			{children}
		</div>
	);
}
