/**
 * The portfolio header's actions on one line: the primary action always shows; lower-priority actions move into
 * a "More" menu, lowest priority first, when the header cannot hold them beside the title. Widths are measured from
 * the rendered buttons (cached per action, re-measured when the language changes), so the decision follows the
 * header's own width, not the viewport.
 *
 * @module components/portfolio/header-actions
 */

import { MoreHorizontal } from "lucide-react";
import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { guideTarget } from "@/lib/guide/entry";

export interface HeaderAction {
	id: string;
	/** Higher stays longer; the action with the highest priority never moves. */
	priority: number;
	button: ReactNode;
	/** The same action as a menu item. */
	item: ReactNode;
}

/** Room the title keeps beside the actions when they share a row (from `sm`). */
export const HEADER_TITLE_MIN = 320;
const GAP = 8;
const MORE_WIDTH = 44;

/**
 * Room the title gives up so that a menu would not hold one lone action ("Import CSV" alone under
 * "More" at 1094 px, and in Arabic at 1024 px). The title's text wraps; the header stays on one line.
 */
export const HEADER_TITLE_YIELD = 112;

/**
 * How many actions fit, in priority order, given the room and each action's measured width. A menu never holds one lone
 * action: when all but one fit, the last one is shown too if it fits in `room + yieldRoom`, otherwise two fold (a phone,
 * where the title stands above and has no room to give). The primary action always shows, so of two actions in all the
 * other one does fold alone; the portfolio always passes three.
 */
export function fittingActions(room: number, widths: readonly number[], yieldRoom = 0): number {
	const total = (count: number) => widths.slice(0, count).reduce((sum, width) => sum + width, 0) + GAP * Math.max(0, count - 1);
	if (total(widths.length) <= room) return widths.length;
	let count = widths.length - 1;
	while (count > 1 && total(count) + GAP + MORE_WIDTH > room) count -= 1;
	if (count === widths.length - 1) count = total(widths.length) <= room + yieldRoom ? widths.length : widths.length - 2;
	return Math.max(1, count);
}

export function HeaderActions({ actions }: { actions: HeaderAction[] }) {
	const { t, i18n } = useTranslation("portfolio");
	const row = useMediaQuery("(min-width: 640px)");
	const byPriority = [...actions].sort((a, b) => b.priority - a.priority);
	const widths = useRef(new Map<string, number>());
	const language = useRef(i18n.language);
	const [shown, setShown] = useState(actions.length);
	const box = useRef<HTMLDivElement | null>(null);
	const [header, setHeader] = useState<HTMLElement | null>(null);
	const setBox = useCallback((node: HTMLDivElement | null) => {
		box.current = node;
		setHeader(node?.closest("header") ?? null);
	}, []);

	if (language.current !== i18n.language) {
		language.current = i18n.language;
		widths.current.clear();
		if (shown !== actions.length) setShown(actions.length);
	}

	useLayoutEffect(() => {
		if (!header || typeof ResizeObserver === "undefined") return;
		const measure = () => {
			for (const node of box.current?.querySelectorAll<HTMLElement>("[data-header-action]") ?? []) {
				const width = node.getBoundingClientRect().width;
				if (width > 0) widths.current.set(node.dataset.headerAction!, Math.ceil(width));
			}
			const width = header.getBoundingClientRect().width;
			if (width <= 0) return;
			const known = byPriority.map((action) => widths.current.get(action.id));
			if (known.some((value) => value === undefined)) return setShown(actions.length);
			const room = width - (row ? HEADER_TITLE_MIN + 12 : 0);
			setShown(fittingActions(room, known as number[], row ? HEADER_TITLE_YIELD : 0));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(header);
		return () => observer.disconnect();
	});

	const visible = new Set(byPriority.slice(0, shown).map((action) => action.id));
	const folded = actions.filter((action) => !visible.has(action.id));
	return (
		<div ref={setBox} className="flex shrink-0 flex-nowrap gap-2" data-header-actions>
			{actions.filter((action) => visible.has(action.id)).map((action) => (
				<span key={action.id} className="inline-flex shrink-0" data-header-action={action.id}>{action.button}</span>
			))}
			{folded.length > 0 && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button variant="outline" size="icon" className="size-11" aria-label={t("actions.more")} {...guideTarget("portfolio.more")}>
							<MoreHorizontal aria-hidden="true" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{folded.map((action) => <Fragment key={action.id}>{action.item}</Fragment>)}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
}
