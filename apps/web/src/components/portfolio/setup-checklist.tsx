/**
 * The first-run setup checklist on `/dashboard`. Each step ticks itself from the account's own rows
 * (`engagement.setupProgress`), never from a click. Every open step
 * has a direct way to the page and "Show me", which starts the matching live guide (source `checklist`); the guide
 * loads lazily through the bridge. Shown until dismissed; when the last step ticks, a short done state shows
 * once (the checklist is dismissed on the server at that moment) and can be closed.
 *
 * @module components/portfolio/setup-checklist
 */

import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight, Circle, CircleHelp, Loader2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isLiveGuideId, type LiveGuideId } from "@sdkdue/db/guide-ids";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountPreferences, useDismissSetupChecklist, useSetupProgress } from "@/hooks/engagement/useEngagement";
import { requestGuide, useGuideBusy, warmGuide } from "@/lib/guide/bridge";
import { SETUP_STEP_IDS, type SetupStepId } from "@sdkdue/db/listing-constants";
import { REGISTER_EXPORT_BLOCKED_ID, registerExportAvailable } from "@/lib/portfolio/register-export";
import { guideTarget } from "@/lib/guide/entry";
import { formatNumber } from "@/lib/number-format";
import type { SetupProgress } from "@/services/engagement/engagementService";

/** The steps, from the shared closed list the server stores (`setupStepsDone`). */
export type SetupStep = SetupStepId;

/** How long "Show me" may stay pending when the guide never starts (its chunk failed to load). */
const SHOW_ME_PENDING_MAX_MS = 8_000;

/** The listings the second step asks for. */
export const SETUP_LISTINGS_GOAL = 3;

/** The live guide each step offers. */
const STEP_GUIDES: Readonly<Record<SetupStep, LiveGuideId>> = {
	listing: "add-your-first-listing",
	portfolio: "import-a-portfolio-from-csv",
	reminders: "set-reminder-stages-and-a-channel",
	export: "export-the-exception-register",
};

/** Which steps are done, from stored data only: the server keeps a step done once it was seen complete. */
export function setupStepsDone(progress: SetupProgress): Record<SetupStep, boolean> {
	return {
		listing: progress.listings >= 1,
		portfolio: progress.listings >= SETUP_LISTINGS_GOAL,
		reminders: progress.remindersReady,
		export: progress.registerExported,
	};
}

export interface SetupChecklistProps {
	/** Opens the add-listing form. */
	onAddListing: () => void;
	/** Opens the register export dialog. */
	onExport: () => void;
	/** Active listings, from the usage the page holds: the export step waits for one (the header's predicate). */
	activeListings?: number;
	/**
	 * Whether the open list (or its loading placeholder) is on the page: the empty portfolio then keeps one line and no
	 * buttons of its own, and the list's "Add listing" is the guide's `portfolio.add`.
	 */
	onOpenChange?: (open: boolean) => void;
	/** The page expects the checklist (empty portfolio shape): hold its place while the preferences load. */
	expectOpen?: boolean;
}

const rowAction = "min-h-11 shrink-0";

export function SetupChecklist({ onAddListing, onExport, onOpenChange, activeListings, expectOpen = false }: SetupChecklistProps) {
	const { t, i18n } = useTranslation("portfolio");
	const preferences = useAccountPreferences();
	const dismissed = preferences.data?.setupChecklistDismissed;
	const progress = useSetupProgress({ enabled: dismissed === false });
	const dismiss = useDismissSetupChecklist();
	// The done state: shown once, from the moment every step is done, until closed.
	const [finished, setFinished] = useState(false);
	const [closed, setClosed] = useState(false);
	// "Show me" answers at once: pending from the press until the guide runs (its card stands),
	// with a bound in case the chunk never loads.
	const guideBusy = useGuideBusy();
	const [starting, setStarting] = useState<SetupStep | null>(null);
	useEffect(() => {
		if (!starting) return undefined;
		if (guideBusy) {
			setStarting(null);
			return undefined;
		}
		const timer = window.setTimeout(() => setStarting(null), SHOW_ME_PENDING_MAX_MS);
		return () => window.clearTimeout(timer);
	}, [starting, guideBusy]);

	const done = progress.data ? setupStepsDone(progress.data) : undefined;
	const complete = Boolean(done && SETUP_STEP_IDS.every((step) => done[step]));
	const { mutate: dismissChecklist } = dismiss;
	useEffect(() => {
		if (!complete || dismissed !== false || finished) return;
		setFinished(true);
		dismissChecklist();
	}, [complete, dismissed, finished, dismissChecklist]);

	const open = !closed && !finished && dismissed === false && !progress.isError;
	useEffect(() => {
		onOpenChange?.(open);
	}, [open, onOpenChange]);
	useEffect(() => () => onOpenChange?.(false), [onOpenChange]);

	if (closed) return null;

	if (finished) {
		return (
			<section aria-labelledby="setup-checklist-title" data-setup-checklist="done" className="flex items-start gap-3 rounded-lg border bg-card p-4 shadow-sm">
				<CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
				<div className="min-w-0 flex-1">
					<h2 id="setup-checklist-title" className="text-base font-semibold">{t("setup.doneTitle")}</h2>
					<p className="text-sm text-muted-foreground">{t("setup.doneBody")}</p>
				</div>
				<Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("setup.close")} onClick={() => setClosed(true)}>
					<X aria-hidden="true" />
				</Button>
			</section>
		);
	}

	// While the preferences load, a page that expects the checklist (an empty portfolio: a new account) holds its place,
	// so the content below does not jump when it arrives (layout shift).
	const holding = expectOpen && dismissed === undefined && preferences.isPending;
	if (!holding && (dismissed !== false || progress.isError)) return null;

	if (!done) {
		return (
			// The open list's own shape: the title block beside the 44 px
			// close, the track, and one row per step built like a row (title, body wrapping on a phone, the action stacked below `sm`).
			<div className="grid gap-3 rounded-lg border bg-card p-4 shadow-sm" aria-busy="true" aria-label={t("setup.loading")} data-setup-checklist="loading">
				<div className="flex items-start justify-between gap-3">
					<div className="grid gap-1">
						<Skeleton className="h-5 w-48" />
						<Skeleton className="h-5 w-32" />
					</div>
					<Skeleton className="size-11" />
				</div>
				<Skeleton className="h-1.5" />
				<div className="grid divide-y">
					{SETUP_STEP_IDS.map((step) => (
						<div key={step} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
							<div className="grid flex-1 gap-1 ps-8">
								<Skeleton className="h-5 w-40" />
								<Skeleton className="h-5" />
								<Skeleton className="h-5 w-2/3 sm:hidden" />
							</div>
							<div className="ps-8 sm:ps-0">
								<Skeleton className="h-11 w-32" />
							</div>
						</div>
					))}
				</div>
			</div>
		);
	}

	const required = SETUP_STEP_IDS.length;
	const completed = SETUP_STEP_IDS.filter((step) => done[step]).length;
	const listings = Math.min(progress.data?.listings ?? 0, SETUP_LISTINGS_GOAL);
	// Exporting with no active listing gives an empty register: the step says so and waits for one.
	const exportBlocked = !registerExportAvailable(activeListings);

	const action = (step: SetupStep): ReactNode => {
		const label = t(`setup.steps.${step}.action`);
		const icon = <ChevronRight className="rtl:scale-x-[-1]" aria-hidden="true" />;
		switch (step) {
			case "listing":
				// The page's own "Add listing" while the portfolio is empty: same words, same guide target.
				return <Button variant="outline" className={rowAction} onClick={onAddListing} {...guideTarget("portfolio.add")}>{t("actions.add")}{icon}</Button>;
			case "export":
				return <Button variant="outline" className={rowAction} disabled={exportBlocked} aria-describedby={exportBlocked ? `setup-${REGISTER_EXPORT_BLOCKED_ID}` : undefined} onClick={onExport}>{label}{icon}</Button>;
			default: {
				const to = step === "portfolio" ? "/dashboard/import" : "/dashboard/settings/reminders";
				return (
					<Button asChild variant="outline" className={rowAction}>
						<Link to={to}>{label}{icon}</Link>
					</Button>
				);
			}
		}
	};

	return (
		<section aria-labelledby="setup-checklist-title" data-setup-checklist="open" className="grid gap-3 rounded-lg border bg-card p-4 shadow-sm">
			<div className="flex items-start justify-between gap-3">
				<div className="grid min-w-0 gap-1">
					<h2 id="setup-checklist-title" className="text-base font-semibold">{t("setup.title")}</h2>
					<p className="text-sm text-muted-foreground">
						{t("setup.requiredProgress", { count: required, done: formatNumber(completed, i18n.language), total: formatNumber(required, i18n.language) })}
					</p>
				</div>
				<Button variant="ghost" size="icon" className="size-11 shrink-0" disabled={dismiss.isPending} aria-label={t("setup.dismiss")} onClick={() => dismiss.mutate()}>
					<X aria-hidden="true" />
				</Button>
			</div>
			{/* The track's edge is --input: 3:1 or more against the card in both themes. */}
			<div aria-hidden="true" className="h-1.5 overflow-hidden rounded-sm border border-input bg-muted" data-setup-track>
				<div className="h-full bg-primary" style={{ inlineSize: `${(completed / required) * 100}%` }} />
			</div>
			<ol className="grid divide-y">
				{SETUP_STEP_IDS.map((step) => {
					const isDone = done[step];
					const guide = STEP_GUIDES[step];
					const blocked = step === "export" && exportBlocked;
					const showMe = !isDone && !blocked && isLiveGuideId(guide);
					const pending = starting === step;
					const title = t(`setup.steps.${step}.title`);
					return (
						<li key={step} data-step={step} data-done={isDone || undefined} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
							<div className="flex min-w-0 flex-1 items-start gap-3">
								{isDone ? (
									<CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
								) : (
									<Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
								)}
								<div className="min-w-0">
									{/* The status wraps under a long title instead of being cut. */}
									<p className="flex flex-wrap items-baseline gap-x-2 text-sm">
										<span className={isDone ? "text-muted-foreground" : "font-medium"}>{title}</span>
										<span className="whitespace-nowrap text-xs text-muted-foreground" data-step-status>
											{t(isDone ? "setup.status.done" : "setup.status.todo")}
										</span>
									</p>
									<p className="text-sm text-muted-foreground">
										{step === "portfolio" && !isDone
											? t("setup.steps.portfolio.count", { listings: formatNumber(listings, i18n.language), goal: formatNumber(SETUP_LISTINGS_GOAL, i18n.language) })
											: t(`setup.steps.${step}.body`)}
									</p>
									{blocked && !isDone && <p id={`setup-${REGISTER_EXPORT_BLOCKED_ID}`} className="text-sm text-muted-foreground" data-export-blocked>{t("register.blocked")}</p>}
								</div>
							</div>
							{!isDone && (
								<div className="flex flex-wrap gap-2 ps-8 sm:ps-0">
									{action(step)}
									{showMe && (
										<Button
											variant="ghost"
											className={rowAction}
											data-guide-show-me={step}
											aria-label={t("setup.showMeLabel", { title })}
											aria-busy={pending || undefined}
											aria-disabled={pending || undefined}
											onPointerEnter={warmGuide}
											onFocus={warmGuide}
											onClick={() => {
												if (pending) return;
												setStarting(step);
												requestGuide(guide, "checklist");
											}}
										>
											{pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CircleHelp aria-hidden="true" />}
											{t("setup.showMe")}
										</Button>
									)}
								</div>
							)}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
