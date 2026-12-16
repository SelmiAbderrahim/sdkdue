/**
 * Overview tab of a listing: one block per form factor with its status, the levels it is measured against, the
 * date that applies and the rule it comes from, why, what to do next and the next-cycle line, plus the listing's
 * own details (exemption, owner email, note).
 *
 * @module components/listing/listing-overview
 */

import { BadgeCheck, ExternalLink, Layers, TriangleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { HelpLink } from "@/components/help/help-link";
import { guideTarget } from "@/lib/guide/entry";
import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/section-card";
import { CONFIRMATION_REASONS, useDeadlineText } from "@/lib/portfolio/deadline-text";
import { windowFor } from "@/lib/portfolio/extension-window";
import { cn } from "@/lib/utils";
import type { ListingDetail, ListingTarget, PolicyRule } from "@/types/portfolio";

import { isolate, useListingFormat } from "./listing-format";

function Item({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
	return (
		<div className={cn("min-w-0", className)}>
			<dt className="text-xs font-medium text-muted-foreground">{label}</dt>
			<dd className="mt-0.5 break-words text-sm">{children}</dd>
		</div>
	);
}

/** "Relies on your confirmation": shown wherever a value rests on the customer's own word. */
export function ConfirmationMark({ className }: { className?: string }) {
	const { t } = useTranslation("common");
	return (
		<p data-confirmation-mark className={cn("inline-flex items-center gap-1.5 text-sm font-medium", className)}>
			<BadgeCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			{t("deadline.customerConfirmed")}
		</p>
	);
}

function TargetBlock({ target, rules, today }: { target: ListingTarget; rules: PolicyRule[] | undefined; today: string }) {
	const { t } = useTranslation("listing");
	const text = useDeadlineText();
	const format = useListingFormat();
	const id = useId();
	const { deadline } = target;
	const rule = deadline.ruleId ? rules?.find((value) => value.policyRuleId === deadline.ruleId) : undefined;
	const days = text.days(deadline.days);
	return (
		<li>
			<article aria-labelledby={id} data-target={target.formFactor} className="rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h3 id={id} className="text-base font-semibold">{text.formFactor(target.formFactor)}</h3>
					<DeadlineStatus status={deadline.status} />
				</div>
				<dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-3">
					<Item label={t("overview.targetApi")}><span className="data">{format.api(target.targetSdk)}</span></Item>
					<Item label={t("overview.requiredUpdate")}><span className="data">{deadline.newUpdateMinApi === null ? "—" : format.api(deadline.newUpdateMinApi)}</span></Item>
					<Item label={t("overview.requiredExisting")}><span className="data">{deadline.existingMinApi === null ? "—" : format.api(deadline.existingMinApi)}</span></Item>
					<Item label={t("overview.date")} className="sm:col-span-3">
						{deadline.governingDate ? (
							<span data-governing-date>
								<span className="font-medium">{text.date(deadline.governingDate)}</span>
								{days && <span className="text-muted-foreground"> · {days}</span>}
								<span className="text-muted-foreground"> · {text.rule(deadline)}</span>
							</span>
						) : (
							<span>
								{t("overview.noDate")}
								<span className="text-muted-foreground"> · {text.rule(deadline)}</span>
							</span>
						)}
						{rule?.sourceUrl && (
							<span className="block">
								<a href={rule.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground">
									{t("overview.ruleSource", { date: format.day(rule.checkedAt) })}
									<ExternalLink className="size-4 shrink-0 rtl:scale-x-[-1]" aria-hidden="true" />
									<span className="sr-only">{t("overview.newTab")}</span>
								</a>
							</span>
						)}
					</Item>
				</dl>
				<div className="mt-4 grid gap-2 border-t pt-4 text-sm">
					<p><span className="font-medium">{t("overview.why")}</span> {text.reason(deadline.reason)}</p>
					{deadline.underlying && (
						<p data-counts-as={deadline.underlying.status} className="font-medium">
							{text.countsAs(deadline.underlying.status)} {text.reason(deadline.underlying.reason)}
						</p>
					)}
					{CONFIRMATION_REASONS.has(deadline.reason) && <ConfirmationMark />}
					<p><span className="font-medium">{t("overview.nextStep")}</span> {text.advice(deadline, rules === undefined ? undefined : windowFor(rules, target, deadline.ruleCycle), today)}</p>
					<p className="text-muted-foreground" data-next-cycle><span className="font-medium text-foreground">{t("overview.nextCycle")}</span> {text.next(deadline)}</p>
				</div>
				<dl className="mt-4 grid gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
					<Item label={t("overview.versionCode")}><span className="data">{target.versionCode === null ? "—" : format.plain(target.versionCode)}</span></Item>
					<Item label={t("overview.versionName")}>{target.versionName ? <bdi dir="ltr" className="data">{target.versionName}</bdi> : "—"}</Item>
					<Item label={t("overview.bundleDate")}>
						{format.day(target.bundleDate)}
						{target.bundleDate && target.bundleDate > today && (
							<span className="mt-1 flex items-start gap-1.5 font-medium" data-future-bundle-date>
								<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
								{t("overview.bundleDateFuture")}
							</span>
						)}
					</Item>
					<Item label={t("overview.source")}>
						{t(`sources.${target.source}`)}
						{target.sourceUpdatedAt && <span className="block text-muted-foreground">{format.when(target.sourceUpdatedAt)}</span>}
					</Item>
				</dl>
			</article>
		</li>
	);
}

function ListingDetails({ listing }: { listing: ListingDetail }) {
	const { t } = useTranslation("listing");
	const format = useListingFormat();
	const confirmed = listing.exemptConfirmedBy !== null && listing.exemptConfirmedAt !== null;
	return (
		<SectionCard title={t("overview.detailsTitle")}>
			<dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
				<Item label={t("overview.exemption")} className="sm:col-span-2">
					{/* One column, one start edge and one gap for the state, the reason and the help link. */}
					<div className="flex flex-col items-start gap-1" data-exemption>
						{!listing.exempt ? (
							<span>{t("overview.exemptNo")}</span>
						) : confirmed ? (
							<>
								<span>{t("overview.exemptConfirmed", { by: isolate(listing.exemptConfirmedBy), date: format.when(listing.exemptConfirmedAt) })}</span>
								<ConfirmationMark />
							</>
						) : (
							<span>{t("overview.exemptUnconfirmed")}</span>
						)}
						{listing.exempt && listing.exemptReason && <span className="whitespace-pre-line text-muted-foreground">{t("overview.exemptReason")} {listing.exemptReason}</span>}
						<HelpLink topic="exemptions" />
					</div>
				</Item>
				<Item label={t("overview.ownerEmail")}>{listing.ownerEmail ? <bdi dir="ltr" className="break-all">{listing.ownerEmail}</bdi> : t("value.none")}</Item>
				<Item label={t("overview.updated")}>{format.when(listing.updatedAt)}</Item>
				<Item label={t("overview.note")} className="sm:col-span-2">{listing.note ? <span className="whitespace-pre-line">{listing.note}</span> : t("value.none")}</Item>
			</dl>
		</SectionCard>
	);
}

export function ListingOverview({ listing, rules, onEdit }: { listing: ListingDetail; rules: PolicyRule[] | undefined; onEdit: () => void }) {
	const { t } = useTranslation("listing");
	const headingId = useId();
	return (
		<div className="grid gap-6">
			<section aria-labelledby={headingId} className="grid gap-3">
				<div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<h2 id={headingId} className="text-base font-semibold">{t("overview.targetsTitle")}</h2>
						<p className="text-sm text-muted-foreground">{t("overview.targetsDescription")}</p>
					</div>
					<div className="flex flex-wrap gap-x-4">
						<HelpLink topic="statuses" {...guideTarget("listing.status-help")} />
						<HelpLink topic="rules" />
					</div>
				</div>
				{listing.targets.length === 0 ? (
					<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center" data-empty="targets" {...guideTarget("listing.targets")}>
						<Layers className="size-8 text-muted-foreground" aria-hidden="true" />
						<p className="font-medium">{t("overview.noTargets")}</p>
						<p className="max-w-md text-sm text-muted-foreground">{t("overview.noTargetsBody")}</p>
						<Button variant="outline" className="min-h-11" onClick={onEdit}>{t("actions.edit")}</Button>
					</div>
				) : (
					<ul className="grid gap-4" {...guideTarget("listing.targets")}>
						{listing.targets.map((target) => <TargetBlock key={target.listingTargetId} target={target} rules={rules} today={listing.today} />)}
					</ul>
				)}
			</section>
			<ListingDetails listing={listing} />
		</div>
	);
}
