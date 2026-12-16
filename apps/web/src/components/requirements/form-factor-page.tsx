/**
 * `/requirements/<slug>` — one form factor's target API level requirement.
 *
 * The facts (levels, dates, state, check date, source) are read from the public rule set with `currentRule`;
 * a later published rule (`upcomingRule`) and a provisional heads-up (`provisionalRule`) are shown only when the
 * table holds them, and a provisional rule shows a level or date only when it has one. A rule's note is English
 * data from the table and is marked `lang="en"`. Without a published rule the page says the rules are being
 * verified, shows Google's pages and no number.
 *
 * Router-free and query-free: prerendered in every language by `prerender/routes`.
 *
 * @module components/requirements/form-factor-page
 */

import { FORM_FACTORS, type FormFactor } from "@sdkdue/db/listing-constants";
import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Section, SectionHeading } from "@/components/landing/primitives";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { PageHero } from "@/components/public/page-hero";
import { PublicLayout } from "@/components/public/public-layout";
import { currentRule, FORM_FACTOR_SLUGS, localToday, provisionalRule, upcomingRule, usePublicRules, type PublicRule } from "@/lib/public-rules";
import { useLocalizedHref } from "@/lib/seo";

import { RuleSources, splitSourceUrl } from "./rule-sources";
import { extensionTiming, ruleTiming, useRuleDate } from "./rule-words";
import { Block, REQUIREMENTS_PATH, RequirementsBreadcrumbs, RequirementsCta } from "./requirements-parts";

/** Canonical path of a form factor's requirement page. */
export function requirementPath(formFactor: FormFactor): string {
	return `${REQUIREMENTS_PATH}/${FORM_FACTOR_SLUGS[formFactor]}`;
}

const linkClass = "inline-flex min-h-11 items-center gap-1.5 rounded-md text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground";

export function FormFactorRequirementPage({ formFactor }: { formFactor: FormFactor }) {
	const { t } = useTranslation("requirements");
	const { rules } = usePublicRules();
	const today = localToday();
	const path = requirementPath(formFactor);

	const rule = currentRule(rules, formFactor, today);
	const later = upcomingRule(rules, formFactor, today);
	const next = later && later !== rule ? later : null;
	const provisional = provisionalRule(rules, formFactor);
	const notes = [...new Set([rule?.note, next?.note].filter((note): note is string => Boolean(note)))];

	const breadcrumbs = [
		{ name: t("breadcrumb.home"), path: "/" },
		{ name: t("breadcrumb.requirements"), path: REQUIREMENTS_PATH },
		{ name: t(`formFactor.${formFactor}`), path },
	];

	return (
		<>
			<MarketingSeo
				path={path}
				title={t(`pages.${formFactor}.meta.title`)}
				description={t(`pages.${formFactor}.meta.description`)}
				breadcrumbs={breadcrumbs}
			/>

			<PublicLayout
				hero={
					<>
						<RequirementsBreadcrumbs items={breadcrumbs} />
						<PageHero eyebrow={t(`formFactor.${formFactor}`)} title={t(`pages.${formFactor}.h1`)} subtitle={t(`pages.${formFactor}.lede`)} />
					</>
				}
			>
				<Section className="!pt-6">
					<div className="flex flex-col gap-8" data-form-factor={formFactor}>
						{rule ? (
							<div className="grid gap-6 lg:grid-cols-2">
								<RuleFacts rule={rule} today={today} />
								<RuleMeaning rule={rule} today={today} />
							</div>
						) : (
							<Verifying rules={rules} />
						)}
						{next ? <NextRule rule={next} /> : null}
						{provisional ? <ProvisionalRule rule={provisional} /> : null}
						{notes.length ? (
							<div className="flex flex-col gap-2 rounded-lg border bg-card p-4" data-rule-note>
								<p className="text-sm font-medium text-foreground">{t("page.noteLabel")}</p>
								{notes.map((note) => (
									<p key={note} lang="en" dir="ltr" className="text-sm leading-6 text-muted-foreground">
										{note}
									</p>
								))}
							</div>
						) : null}
					</div>
				</Section>

				<Block labelledBy="requirement-exemptions">
					<div className="flex max-w-3xl flex-col gap-4">
						<SectionHeading align="start" id="requirement-exemptions" title={t("page.exemptions.title")} />
						<p className="text-sm leading-7 text-muted-foreground">{t("page.exemptions.body")}</p>
						<HubLink />
					</div>
				</Block>

				<OtherFormFactors current={formFactor} />

				<RequirementsCta />
			</PublicLayout>
		</>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-1 border-b py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
			<dt className="text-sm text-muted-foreground">{label}</dt>
			<dd className="text-sm font-medium text-foreground sm:text-end">{children}</dd>
		</div>
	);
}

function RuleFacts({ rule, today }: { rule: PublicRule; today: string }) {
	const { t } = useTranslation("requirements");
	const day = useRuleDate();
	const timing = ruleTiming(rule, today);
	const extension = extensionTiming(rule, today);
	const { host } = splitSourceUrl(rule.sourceUrl);
	return (
		<div className="pp-card flex flex-col gap-2 p-6">
			<h2 className="text-lg font-medium tracking-tight text-foreground">{t("page.factsTitle")}</h2>
			<dl data-rule-facts>
				<Fact label={t("page.facts.newUpdates")}>
					<span className="data">{t("table.level", { level: rule.newUpdateMinApi })}</span>
				</Fact>
				<Fact label={t("page.facts.existing")}>
					<span className="data">{t("table.levelOrHigher", { level: rule.existingMinApi })}</span>
				</Fact>
				<Fact label={t(timing === "inForce" ? "page.facts.inForceSince" : "page.facts.takesEffect")}>
					<span className="whitespace-nowrap">{day(rule.effectiveDate!)}</span>
				</Fact>
				<Fact label={t("page.facts.extension")}>
					{rule.extensionUntil ? (
						<span className="whitespace-nowrap">{t(extension === "ended" ? "table.extensionEnded" : "table.extensionUntil", { date: day(rule.extensionUntil) })}</span>
					) : (
						<span className="text-muted-foreground">{t("table.notPublished")}</span>
					)}
				</Fact>
				<Fact label={t("page.facts.state")}>{t(`table.states.${timing}`)}</Fact>
				<Fact label={t("page.facts.checked")}>
					<span className="whitespace-nowrap">{day(rule.checkedAt)}</span>
				</Fact>
				<Fact label={t("page.facts.source")}>
					<a href={rule.sourceUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
						<span dir="ltr">{host}</span>
						<ExternalLink className="h-3.5 w-3.5 rtl:scale-x-[-1]" aria-hidden="true" />
						<span className="sr-only">{t("sources.newTab")}</span>
					</a>
				</Fact>
			</dl>
		</div>
	);
}

function RuleMeaning({ rule, today }: { rule: PublicRule; today: string }) {
	const { t } = useTranslation("requirements");
	const day = useRuleDate();
	const inForce = ruleTiming(rule, today) === "inForce";
	const extension = extensionTiming(rule, today);
	const date = day(rule.effectiveDate!);
	return (
		<div className="flex flex-col gap-3" data-rule-meaning={inForce ? "inForce" : "upcoming"}>
			<h2 className="text-lg font-medium tracking-tight text-foreground">{t("page.meaningTitle")}</h2>
			<p className="text-sm leading-7 text-foreground">
				{inForce ? t("page.meaning.hidden", { level: rule.existingMinApi }) : t("page.meaning.willHide", { level: rule.existingMinApi, date })}
			</p>
			<p className="text-sm leading-7 text-foreground">
				{inForce ? t("page.meaning.rejected", { level: rule.newUpdateMinApi }) : t("page.meaning.willReject", { level: rule.newUpdateMinApi, date })}
			</p>
			{extension !== "none" && rule.extensionUntil ? (
				<p className="text-sm leading-7 text-muted-foreground">
					{t(extension === "ended" ? "page.meaning.extensionEnded" : "page.meaning.extensionOpen", { date: day(rule.extensionUntil) })}
				</p>
			) : null}
		</div>
	);
}

function NextRule({ rule }: { rule: PublicRule }) {
	const { t } = useTranslation("requirements");
	const day = useRuleDate();
	return (
		<div className="flex flex-col gap-2 rounded-lg border bg-card p-4" data-rule-next>
			<h2 className="text-base font-medium text-foreground">{t("page.next.title")}</h2>
			<p className="text-sm leading-6 text-foreground">
				{t("page.next.body", { date: day(rule.effectiveDate!), level: rule.newUpdateMinApi, existingLevel: rule.existingMinApi })}
			</p>
		</div>
	);
}

function ProvisionalRule({ rule }: { rule: PublicRule }) {
	const { t } = useTranslation("requirements");
	const day = useRuleDate();
	return (
		<div className="flex flex-col gap-2 rounded-lg border border-dashed bg-card p-4" data-rule-provisional>
			<h2 className="text-base font-medium text-foreground">{t("page.provisional.title")}</h2>
			<p className="text-sm leading-6 text-foreground">{t("page.provisional.body")}</p>
			{rule.newUpdateMinApi !== null ? <p className="text-sm leading-6 text-muted-foreground">{t("page.provisional.level", { level: rule.newUpdateMinApi })}</p> : null}
			{rule.effectiveDate ? <p className="text-sm leading-6 text-muted-foreground">{t("page.provisional.date", { date: day(rule.effectiveDate) })}</p> : null}
		</div>
	);
}

function Verifying({ rules }: { rules: readonly PublicRule[] }) {
	const { t } = useTranslation("requirements");
	return (
		<div className="flex flex-col gap-3 rounded-lg border border-dashed bg-card p-4" data-rules-empty>
			<h2 className="text-base font-medium text-foreground">{t("page.verifying.title")}</h2>
			<p className="text-sm leading-6 text-foreground">{t("page.verifying.body")}</p>
			<RuleSources rules={rules} />
		</div>
	);
}

function HubLink() {
	const { t } = useTranslation("requirements");
	const localize = useLocalizedHref();
	return (
		<a href={localize(REQUIREMENTS_PATH)} className={`${linkClass} self-start font-medium`}>
			{t("page.hubLink")}
		</a>
	);
}

function OtherFormFactors({ current }: { current: FormFactor }) {
	const { t } = useTranslation("requirements");
	const localize = useLocalizedHref();
	return (
		<Block labelledBy="requirement-others">
			<div className="flex flex-col gap-6">
				<SectionHeading align="start" id="requirement-others" title={t("page.othersTitle")} />
				<ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-other-form-factors>
					{FORM_FACTORS.filter((formFactor) => formFactor !== current).map((formFactor) => (
						<li key={formFactor} className="flex">
							<a href={localize(requirementPath(formFactor))} className="pp-card flex min-h-11 w-full flex-col gap-1 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
								<span className="font-medium text-foreground">{t(`formFactor.${formFactor}`)}</span>
								<span className="text-sm text-muted-foreground">{t("page.otherLabel")}</span>
							</a>
						</li>
					))}
				</ul>
			</div>
		</Block>
	);
}
