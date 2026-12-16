// The list of guides: "What do you want to do?", a search over titles and keywords, "Suggested for you now", then
// every guide by group. Built on the shared Dialog (focus trap, Escape, scrim): a panel above the launcher from `md`
// up, a bottom sheet below, each of a fixed height so the search field never moves while the list changes. It draws the rows it is given.
import { Search } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { stopGuideTypeAhead, takeGuideTypedKeys } from "@/lib/guide/bridge";
import { closestGuides, GUIDE_UNSUPPORTED, guideSearchWords, guideUnsupportedIn, searchGuides, type GuideSearchOptions, type GuideUnsupportedId } from "@/lib/guide/search";

export interface GuidePickerRow {
	id: LiveGuideId;
	title: string;
	keywords: readonly string[];
	group: string;
	groupName: string;
	/** "N steps": the total this account sees, the same number every card of the run shows. */
	steps: number;
	/** How many steps the guide holds (indexes); defaults to `steps`. */
	length?: number;
	/** A stopped guide's place, from 0: "In progress · Continue from step N". */
	resumeAt?: number | null;
	/** The number "Continue from step N" shows for `resumeAt`, in the run's numbering; defaults to `resumeAt + 1`. */
	resumeNumber?: number | null;
	/** Whether step `resumeAt` can be opened on its own page; else the row offers "Start again". */
	resumable?: boolean;
	/** Done: from the account's saved `guidesCompleted` only. */
	done?: boolean;
}

export interface GuidePickerProps {
	rows: readonly GuidePickerRow[];
	suggested: readonly LiveGuideId[];
	onStart: (guide: LiveGuideId, options: { source: "picker" | "suggestion" | "resume"; fromStep?: number }) => void;
	onClose: () => void;
	/** The public guide in the interface language: the link offered when nothing matches. */
	readAllHref: string;
	/** The reader's filler words and the unsupported subjects' terms (`guide:search.*`). */
	search?: GuideSearchOptions & { unsupportedTerms?: (id: GuideUnsupportedId) => readonly string[] };
}

const ROW = "flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-start text-sm transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const LINK = "inline-flex min-h-11 items-center text-xs text-primary underline";

/**
 * A press on the scrim closes the picker and nothing else: Radix closes on `pointerdown`, the scrim leaves with it, and the
 * `click` that follows would land on the page control under it (a button under the picker opening its form). That click is swallowed.
 */
function swallowNextClick(): void {
	const stop = (event: Event) => {
		event.preventDefault();
		event.stopPropagation();
		done();
	};
	const done = () => {
		window.clearTimeout(timer);
		document.removeEventListener("click", stop, true);
	};
	document.addEventListener("click", stop, true);
	const timer = window.setTimeout(done, 1000);
}

export function GuidePicker({ rows, suggested, onStart, onClose, readAllHref, search = {} }: GuidePickerProps) {
	const { t } = useTranslation("guide");
	const input = useRef<HTMLInputElement | null>(null);
	const list = useRef<HTMLDivElement | null>(null);
	// Closed to start a guide: the guide's card takes the focus, so the picker returns it nowhere (its opener, the
	// launcher, hides while a guide runs, and the page's main region would take it instead).
	const starting = useRef(false);
	const start: GuidePickerProps["onStart"] = (guide, options) => {
		starting.current = true;
		onStart(guide, options);
	};
	const [q, setQ] = useState("");
	const options = useMemo<GuideSearchOptions>(() => ({ ignore: search.ignore }), [search.ignore]);
	const words = useMemo(() => guideSearchWords(q, options), [q, options]);
	const found = useMemo(() => searchGuides(rows, q, options), [rows, q, options]);
	const closest = useMemo(() => (found.length === 0 ? closestGuides(rows, q, options) : []), [found.length, rows, q, options]);
	const unsupported = useMemo(() => (search.unsupportedTerms ? guideUnsupportedIn(q, search.unsupportedTerms) : []), [q, search.unsupportedTerms]);
	const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
	const suggestions = useMemo(() => (q.trim().length === 0 ? suggested.map((id) => byId.get(id)).filter((row): row is GuidePickerRow => Boolean(row)).slice(0, 3) : []), [q, suggested, byId]);
	// Every guide is listed in its own group, a suggested one too; the ones the account finished go last.
	const groups = useMemo(() => {
		const out: { key: string; name: string; rows: GuidePickerRow[] }[] = [];
		for (const row of found) {
			const group = out.find((item) => item.key === row.group);
			if (group) group.rows.push(row);
			else out.push({ key: row.group, name: row.groupName, rows: [row] });
		}
		const later = (row: GuidePickerRow) => (row.done ? 1 : 0);
		if (words.length === 0) for (const group of out) group.rows.sort((a, b) => later(a) - later(b));
		return out;
	}, [found, words.length, t]);

	// The keys typed between the press on "Guide me" and this first drawing (the chunk may have been loading).
	useLayoutEffect(() => {
		const typed = takeGuideTypedKeys();
		if (typed) setQ(typed);
		return () => stopGuideTypeAhead();
	}, []);

	// The list's keys: Down from the field enters the list; Up, Down, Home and End move between its rows'
	// buttons; a printable key goes back to the field and is typed there. Enter is the button's own.
	const rowButtons = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button[data-guide-start]:not(:disabled)") ?? []);
	const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key !== "ArrowDown") return;
		const first = rowButtons()[0];
		if (!first) return;
		event.preventDefault();
		first.focus();
	};
	const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
		const buttons = rowButtons();
		const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
		if (at < 0) return;
		const move = (to: number) => {
			event.preventDefault();
			buttons[to]?.focus();
		};
		if (event.key === "ArrowDown") return move(Math.min(at + 1, buttons.length - 1));
		if (event.key === "ArrowUp") {
			if (at === 0) {
				event.preventDefault();
				input.current?.focus();
				return;
			}
			return move(at - 1);
		}
		if (event.key === "Home") return move(0);
		if (event.key === "End") return move(buttons.length - 1);
		if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			event.preventDefault();
			setQ((previous) => previous + event.key);
			input.current?.focus();
		}
	};

	const row = (item: GuidePickerRow, source: "picker" | "suggestion"): ReactNode => {
		const resumeAt = item.resumeAt;
		const stoppedAt = !item.done && resumeAt !== null && resumeAt !== undefined && resumeAt >= 0 && resumeAt < (item.length ?? item.steps) ? resumeAt : null;
		const shownAt = stoppedAt === null ? 0 : (item.resumeNumber ?? stoppedAt + 1);
		// One state per guide: Done wins over a stored place; a place it cannot reopen says "Start again" (G3).
		const inProgress = stoppedAt !== null && item.resumable !== false;
		const startAgain = stoppedAt !== null && item.resumable === false;
		const state = item.done ? t("picker.doneSteps", { count: item.steps }) : t("picker.steps", { count: item.steps });
		return (
			<li key={`${source}-${item.id}`} className="grid" data-guide-row={item.id} data-source={source} data-done={item.done || undefined}>
				<button type="button" className={ROW} onClick={() => start(item.id, inProgress ? { source: "resume", fromStep: stoppedAt! } : { source })} data-guide-start>
					<span className="font-medium">{item.title}</span>
					<span className="shrink-0 text-xs text-muted-foreground" data-guide-row-state>{state}</span>
				</button>
				{inProgress || startAgain || item.done ? (
					<p className="flex flex-wrap items-center gap-x-3 px-2 text-xs text-muted-foreground">
						{inProgress && <button type="button" className={LINK} onClick={() => start(item.id, { source: "resume", fromStep: stoppedAt! })} data-guide-resume>{t("picker.inProgress", { n: shownAt })}</button>}
						{startAgain && <span data-guide-stopped-at>{t("picker.stoppedAt", { n: shownAt })}</span>}
						<button type="button" className={LINK} onClick={() => start(item.id, { source })} data-guide-restart>{t(startAgain ? "picker.startAgain" : "picker.restart")}</button>
					</p>
				) : null}
			</li>
		);
	};

	const notes = unsupported.map((id) => {
		const entry = GUIDE_UNSUPPORTED.find((item) => item.id === id)!;
		const nearest = entry.guide ? byId.get(entry.guide) : undefined;
		return (
			<div key={id} className="grid gap-1 rounded-md border px-3 py-2" data-guide-unsupported={id}>
				<p className="text-sm">{t(`search.unsupported.${id}.text`)}</p>
				{nearest && <button type="button" className={`${LINK} justify-self-start`} onClick={() => start(nearest.id, { source: "picker" })} data-guide-nearest>{t("search.nearest", { title: nearest.title })}</button>}
			</div>
		);
	});

	return (
		<Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
			<DialogContent
				data-guide-picker=""
				data-toast-exempt=""
				aria-describedby={undefined}
				onOpenAutoFocus={(event) => { event.preventDefault(); input.current?.focus({ preventScroll: true }); }}
				onCloseAutoFocus={(event) => { if (starting.current) event.preventDefault(); }}
				onPointerDownOutside={(event) => {
					// Closed here, with the click that follows swallowed: never the page control under the scrim.
					event.preventDefault();
					swallowNextClick();
					onClose();
				}}
				// `!`: every window's own maximum (`.dialog-panel` in globals.css) is important, and taller than the room above the
				// button: at a height of 720 px the picker ran 8 px past the top edge (dialog sweep).
				className="inset-x-0 bottom-0 top-auto mx-0 flex h-auto !max-h-[85dvh] w-full max-w-none flex-col rounded-b-none md:inset-x-auto md:bottom-20 md:end-4 md:!max-h-[min(34rem,calc(100dvh-7rem))] md:w-[26rem] md:rounded-b-lg"
			>
				<div className="grid shrink-0 gap-3 border-b p-4 pe-14">
					<DialogTitle className="text-base font-semibold">{t("picker.title")}</DialogTitle>
					<DialogDescription className="sr-only">{t("picker.description")}</DialogDescription>
					<div className="relative">
						<Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
						<Input ref={input} type="search" value={q} onChange={(event) => setQ(event.target.value)} onKeyDown={onFieldKey} placeholder={t("picker.search")} aria-label={t("picker.search")} className="ps-9" data-draft-ignore data-guide-search />
					</div>
				</div>
				{/* The window sizes to its content up to its maximum height; only the list scrolls. */}
				<div ref={list} className="grid min-h-0 shrink content-start gap-4 overflow-y-auto p-4" onKeyDown={onListKey} data-guide-list>
					{notes}
					{suggestions.length > 0 && (
						<section aria-labelledby="guide-picker-suggested">
							<h3 id="guide-picker-suggested" className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("picker.suggested")}</h3>
							<ul className="grid" data-guide-suggested>{suggestions.map((item) => row(item, "suggestion"))}</ul>
						</section>
					)}
					{found.length === 0 ? (
						<div className="grid gap-2 px-2" role="status" data-guide-empty>
							<p className="text-sm">{t("picker.empty", { q: q.trim() })}</p>
							{unsupported.length === 0 && <p className="text-xs text-muted-foreground">{t("search.emptyHint")}</p>}
							{closest.length > 0 && (
								<section aria-labelledby="guide-picker-closest">
									<h3 id="guide-picker-closest" className="pb-1 text-xs font-medium text-muted-foreground">{t("search.closest")}</h3>
									<ul className="grid" data-guide-closest>{closest.map((item) => row(item, "picker"))}</ul>
								</section>
							)}
							<a href={readAllHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-primary underline" data-guide-read-all>{t("picker.readAll")}<span className="sr-only"> {t("live.newTab")}</span></a>
						</div>
					) : (
						<section aria-label={words.length > 0 ? t("picker.results") : t("picker.all")}>
							{words.length === 0 && <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("picker.all")}</h3>}
							{groups.map((group) => (
								<div key={group.key} className="grid gap-1 pt-2">
									<h4 className="px-2 text-sm font-semibold">{group.name}</h4>
									<ul className="grid" data-group={group.key}>{group.rows.map((item) => row(item, "picker"))}</ul>
								</div>
							))}
						</section>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
