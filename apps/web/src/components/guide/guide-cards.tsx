// The live guide's cards: the step card, the away card and the done card, and the sentence with its control chips.
// They draw what they are given; every rule is the engine's. Look: `rounded-lg` card,
// `shadow-sm`, `rounded-md` buttons, no motion.
import { CircleCheck, CirclePause, ExternalLink, X } from "lucide-react";
import { forwardRef, useId, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseGuideText } from "@/lib/guide/text";
import type { LiveGuideButtons } from "@/lib/guide/types";

/** A step's sentence: plain runs and the names of controls, each as a chip isolated from the sentence's direction. */
export function GuideSentence({ text }: { text: string }) {
	const { t } = useTranslation();
	return (
		<>
			{parseGuideText(text).map((part, index) =>
				part.kind === "text" ? (
					<span key={index}>{part.text}</span>
				) : (
					<bdi key={index} className="mx-0.5 inline-block rounded-md border bg-muted px-1.5 font-medium text-foreground" data-guide-chip>
						{t(part.key)}
					</bdi>
				),
			)}
		</>
	);
}

/**
 * "Open {opener}, then {control}.": both as chips; the control is the next opener of a chain, else the step's first
 * control that is not the opener itself ("Open Account menu, then Account menu."). With no other control the
 * sentence names the opener alone.
 */
export function guideViaText(t: (key: string, options?: Record<string, unknown>) => string, openerKey: string, text: string, thenKey?: string): string {
	const named = thenKey ?? parseGuideText(text).flatMap((part) => (part.kind === "key" && part.key !== openerKey ? [part.key] : []))[0] ?? null;
	if (!named || named === openerKey) return t("guide:live.viaOnly", { opener: `<ui>${openerKey}</ui>`, interpolation: { escapeValue: false } });
	return t("guide:live.via", { opener: `<ui>${openerKey}</ui>`, control: `<ui>${named}</ui>`, interpolation: { escapeValue: false } });
}

const CARD = "pointer-events-auto grid w-[min(22rem,calc(100vw-1rem))] gap-2 rounded-lg border bg-card p-4 text-card-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Every card is `position: fixed` over the viewport, inside a window too: it never takes room in a dialog's flow. */
export type GuideCardMode = "floating" | "sheet-top" | "sheet-bottom";

function cardClass(mode: GuideCardMode, placed: boolean): string {
	return cn(
		CARD,
		mode === "floating" && "fixed",
		// A docked sheet keeps 8 px (`CARD_MARGIN`, or the safe area) from every edge of the window, like a floating card.
		mode === "sheet-top" && "fixed inset-x-2 top-[max(0.5rem,env(safe-area-inset-top))] w-auto",
		mode === "sheet-bottom" && "fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] w-auto",
		!placed && "invisible",
	);
}

function CardHead({ count, onStop, more }: { count: ReactNode; onStop: () => void; more?: ReactNode }) {
	const { t } = useTranslation("guide");
	return (
		<div className="-mt-2 -me-2 flex items-center justify-between gap-2">
			<p className="text-xs font-medium text-muted-foreground" data-guide-count>{count}</p>
			<span className="flex items-center">
				{more}
				<Button type="button" variant="ghost" size="icon" aria-label={t("live.stop")} onClick={onStop} data-guide-stop>
					<X aria-hidden="true" />
				</Button>
			</span>
		</div>
	);
}

export interface GuideStepCardProps {
	/** The step's id in its guide (`data-guide-step`): the counter leaves passed steps out, so N is not the index. */
	stepId?: string;
	n: number;
	total: number;
	title: string;
	text: string;
	commit: boolean;
	buttons: LiveGuideButtons;
	alreadyDone?: number;
	/** "Show me those steps": the steps the page showed done, from the first. */
	onReviewPast?: () => void;
	/** The listing "Do it for me" opened, read from the page; never stored. */
	openedName?: string | null;
	/** The target is a navigation item showing its icon only: "It is the lit icon". */
	iconOnly?: boolean;
	fullGuideHref?: string | null;
	onNext: () => void;
	onDo: () => void;
	/** The step's control cannot be pressed yet (the card says what to choose first): "Do it for me" waits. */
	doDisabled?: boolean;
	onBack: () => void;
	onSkip: () => void;
	onLater: () => void;
	onStop: () => void;
	style?: CSSProperties;
	mode: GuideCardMode;
	placed: boolean;
	dir: "ltr" | "rtl";
}

/** The step card: a non-modal dialog named by its title. Its buttons are its step kind's (`liveGuideButtonsOf`). */
export const GuideStepCard = forwardRef<HTMLDivElement, GuideStepCardProps>(function GuideStepCard(
	{ stepId, n, total, title, text, commit, buttons, alreadyDone = 0, onReviewPast, openedName, iconOnly = false, fullGuideHref, onNext, onDo, doDisabled = false, onBack, onSkip, onLater, onStop, style, mode, placed, dir },
	ref,
) {
	const { t } = useTranslation("guide");
	const titleId = useId();
	const textId = useId();
	const forward = buttons.forward;
	return (
		<div ref={ref} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={textId} tabIndex={-1} style={style} dir={dir} className={cardClass(mode, placed)} data-guide-card="step" data-step={n} data-guide-step={stepId} data-mode={mode} data-commit={commit || undefined}>
			<CardHead count={t("live.stepCount", { n, total })} onStop={onStop} />
			{alreadyDone > 0 && (
				<p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground" data-guide-already-done>
					<span>{t("live.alreadyDone", { count: alreadyDone })}</span>
					{onReviewPast && <button type="button" className="inline-flex min-h-11 items-center text-primary underline" onClick={onReviewPast} data-guide-review-past>{t("live.reviewPast")}</button>}
				</p>
			)}
			{openedName && (
				<p className="text-xs text-muted-foreground" data-guide-opened>
					{t("live.opened")} <bdi className="font-medium text-foreground">{openedName}</bdi>
				</p>
			)}
			<h2 id={titleId} className="text-base font-semibold">{title}</h2>
			<p id={textId} className="text-sm leading-6"><GuideSentence text={text} />{iconOnly && <span data-guide-icon-only> {t("live.navIcon")}</span>}</p>
			{commit && <p className="text-sm text-muted-foreground" data-guide-commit-line>{t("live.commitWait")}</p>}
			{fullGuideHref && (
				<p className="text-sm">
					<a href={fullGuideHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary underline" data-guide-full>
						{t("live.readFull")}<ExternalLink aria-hidden="true" className="size-4 rtl:scale-x-[-1]" /><span className="sr-only">{t("live.newTab")}</span>
					</a>
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2 pt-1">
				{buttons.back && <Button type="button" variant="ghost" onClick={onBack} data-guide-back>{t("live.back")}</Button>}
				<span className="flex-1" />
				{buttons.skip && <Button type="button" variant="outline" onClick={onSkip} data-guide-skip>{t("live.skip")}</Button>}
				{buttons.later && <Button type="button" variant="outline" onClick={onLater} data-guide-later>{t("live.later")}</Button>}
				{forward === "do" ? <Button type="button" onClick={onDo} disabled={doDisabled} data-guide-do>{t("live.doIt")}</Button>
					: forward ? <Button type="button" onClick={onNext} data-guide-next>{forward === "finish" ? t("live.finish") : t("live.next")}</Button> : null}
			</div>
		</div>
	);
});

export interface GuideAwayCardProps {
	n: number;
	total: number;
	title: string;
	away: "elsewhere" | "missing" | "loop";
	/** The control key of what did not appear (`missing`): named in the sentence. */
	part?: string | null;
	/** The screen's own name (`elsewhere`): "This step is on the {screen}." */
	screen?: string | null;
	action?: { kind: "go"; to: string } | { kind: "back"; step: number; to: string | null } | null;
	/** The number "Back to step {m}" names, in the run's numbering; defaults to the step's place. */
	backNumber?: number;
	onBackToStep: (step: number) => void;
	/** "Take me there": the runtime goes to the address (path, panel and tab only). */
	onGo: (to: string) => void;
	onStop: () => void;
	style?: CSSProperties;
	mode: GuideCardMode;
	placed: boolean;
	dir: "ltr" | "rtl";
}

/** The away card: the step is not on this screen, its part did not come, or the guide went in circles. Centred, nothing dimmed; the way back is its primary. */
export const GuideAwayCard = forwardRef<HTMLDivElement, GuideAwayCardProps>(function GuideAwayCard(
	{ n, total, title, away, part, screen, action, backNumber, onBackToStep, onGo, onStop, style, mode, placed, dir },
	ref,
) {
	const { t } = useTranslation("guide");
	const titleId = useId();
	const textId = useId();
	const sentence =
		away === "loop" ? t("live.awayLoop")
		: away === "missing" ? (part ? t("live.awayMissingPart", { part: `<ui>${part}</ui>`, interpolation: { escapeValue: false } }) : t("live.awayMissing"))
		: screen ? t("live.awayScreen", { screen, interpolation: { escapeValue: false } })
		: t("live.awayText");
	return (
		<div ref={ref} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={textId} tabIndex={-1} style={style} dir={dir} className={cardClass(mode, placed)} data-guide-card="away" data-step={n} data-away={away}>
			<CardHead count={t("live.stepCount", { n, total })} onStop={onStop} />
			<h2 id={titleId} className="text-base font-semibold">{title}</h2>
			<p id={textId} className="text-sm leading-6"><GuideSentence text={sentence} /></p>
			<div className="flex flex-wrap items-center gap-2 pt-1">
				<Button type="button" variant="ghost" onClick={onStop} data-guide-stop-text>{t("live.stop")}</Button>
				<span className="flex-1" />
				{action?.kind === "go" ? (
					<Button type="button" onClick={() => onGo(action.to)} data-guide-take-me>{t("live.takeMe")}</Button>
				) : action?.kind === "back" ? (
					<Button type="button" onClick={() => onBackToStep(action.step)} data-guide-back-to-step>{t("live.backToStep", { m: backNumber ?? action.step + 1 })}</Button>
				) : null}
			</div>
		</div>
	);
});

export interface GuideDoneCardProps {
	title: string;
	result?: string | null;
	/** The paused end: not done; how many steps were done, where it continues, whether this run wrote. */
	paused?: { done: number; total: number; at: number; wrote: boolean; /** "Continue from step N", in the run's numbering. */ n?: number } | null;
	onContinue?: () => void;
	next?: { title: string; onStart: () => void } | null;
	onClose: () => void;
	dir: "ltr" | "rtl";
}

/**
 * The end card, where the launcher stands. Done: the success mark, the result, the next guide ("Next guide" with its
 * title on its own line) and Close. Paused: no success mark, a truthful count, "Continue from
 * step {n}" and Close; never "Nothing was sent or saved" when a step of this run wrote.
 */
export const GuideDoneCard = forwardRef<HTMLDivElement, GuideDoneCardProps>(function GuideDoneCard({ title, result, paused, onContinue, next, onClose, dir }, ref) {
	const { t } = useTranslation("guide");
	const titleId = useId();
	const nextId = useId();
	return (
		<div ref={ref} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-description={paused ? t("live.pausedLabel", { title }) : t("live.doneLabel", { title })} tabIndex={-1} dir={dir} className={cn(CARD, "fixed bottom-[max(1rem,env(safe-area-inset-bottom))] end-4")} data-guide-card="done" data-guide-paused={paused ? "" : undefined}>
			<div className="flex items-center gap-2">
				{paused ? <CirclePause aria-hidden="true" className="size-5 text-muted-foreground" /> : <CircleCheck aria-hidden="true" className="size-5 text-green-700 dark:text-green-400" />}
				<h2 id={titleId} className="text-base font-semibold">{paused ? t("live.pausedTitle") : t("live.doneTitle")}</h2>
			</div>
			{paused ? (
				<p className="text-sm" data-guide-paused-text>
					{t("live.pausedCount", { done: paused.done, total: paused.total })} {paused.wrote ? t("live.pausedRest") : t("live.pausedNothing")}
				</p>
			) : result ? <p className="text-sm leading-6"><GuideSentence text={result} /></p> : null}
			{next && !paused && (
				<p id={nextId} className="text-sm text-muted-foreground" data-guide-next-title>{next.title}</p>
			)}
			<div className="flex flex-wrap items-center gap-2 pt-1">
				<Button type="button" variant="ghost" onClick={onClose} data-guide-close>{t("live.close")}</Button>
				<span className="flex-1" />
				{paused && onContinue && <Button type="button" onClick={onContinue} data-guide-continue>{t("live.continueFrom", { n: paused.n ?? paused.at + 1 })}</Button>}
				{next && !paused && <Button type="button" onClick={next.onStart} aria-describedby={nextId} data-guide-next-guide>{t("live.doneNextShort")}</Button>}
			</div>
		</div>
	);
});
