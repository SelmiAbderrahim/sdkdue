/**
 * The landing page's plain sections: how SDKDue works, who it is for, the deadline-check band and the
 * closing call to action. Router-free and session-light so the page prerenders.
 *
 * @module components/landing/landing-sections
 */

import { ArrowRight, BellRing, FileSpreadsheet, ListChecks, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useLocalizedHref } from "@/lib/seo";
import { Section, SectionHeading } from "./primitives";

const HOW_ITEMS: { key: "portfolio" | "reminders" | "register"; icon: LucideIcon }[] = [
	{ key: "portfolio", icon: ListChecks },
	{ key: "reminders", icon: BellRing },
	{ key: "register", icon: FileSpreadsheet },
];

/** A ruled list: one row per item, hairlines between, no cards. */
function RuledItems({ items }: { items: { key: string; title: string; body: string; icon?: ReactNode }[] }) {
	return (
		<ul className="mt-8 grid border-t border-border md:grid-cols-3 md:border-t-0">
			{items.map((item) => (
				<li key={item.key} className="border-b border-border py-6 md:border-b-0 md:border-t md:pe-8 md:pt-6" data-item={item.key}>
					<div className="flex items-center gap-2">
						{item.icon}
						<h3 className="text-base font-semibold">{item.title}</h3>
					</div>
					<p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
				</li>
			))}
		</ul>
	);
}

export function HowItWorksSection() {
	const { t } = useTranslation("landing");
	return (
		<Section id="how-it-works">
			<SectionHeading align="start" eyebrow={t("how.eyebrow")} title={t("how.title")} subtitle={t("how.lede")} />
			<RuledItems
				items={HOW_ITEMS.map(({ key, icon: Icon }) => ({
					key,
					title: t(`how.${key}.title`),
					body: t(`how.${key}.body`),
					icon: <Icon aria-hidden className="size-4 shrink-0 text-primary" />,
				}))}
			/>
		</Section>
	);
}

export function AudienceSection() {
	const { t } = useTranslation("landing");
	return (
		<Section id="audience">
			<SectionHeading align="start" eyebrow={t("audience.eyebrow")} title={t("audience.title")} />
			<ul className="mt-8 grid gap-4 md:grid-cols-2">
				{(["agencies", "publishers"] as const).map((key) => (
					<li key={key} className="rounded-lg border border-border bg-card p-6 shadow-sm" data-item={key}>
						<h3 className="text-base font-semibold">{t(`audience.${key}.title`)}</h3>
						<p className="mt-2 text-sm leading-6 text-muted-foreground">{t(`audience.${key}.body`)}</p>
					</li>
				))}
			</ul>
		</Section>
	);
}

export function DeadlineCheckBand() {
	const { t } = useTranslation("landing");
	const localize = useLocalizedHref();
	return (
		<Section id="deadline-check">
			<div className="flex flex-col gap-6 border-y border-border py-8 md:flex-row md:items-center md:justify-between">
				<div className="max-w-2xl">
					<h2 className="font-display text-2xl font-medium sm:text-3xl">{t("check.title")}</h2>
					<p className="mt-2 text-muted-foreground">{t("check.body")}</p>
				</div>
				<a href={localize("/deadline-check")} className="pp-cta shrink-0">
					{t("check.cta")}
					<ArrowRight aria-hidden className="pp-arrow" />
				</a>
			</div>
		</Section>
	);
}

export function FinalCta({ signedIn, dashboard }: { signedIn: boolean; dashboard: string }) {
	const { t } = useTranslation("landing");
	const localize = useLocalizedHref();
	return (
		<Section id="start">
			<div className="flex flex-col items-start gap-6 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-10">
				<h2 className="font-display max-w-2xl text-2xl font-medium sm:text-3xl">{t("final.title")}</h2>
				<p className="max-w-2xl text-muted-foreground">{t("final.body")}</p>
				<div className="flex flex-wrap gap-3">
					{signedIn ? (
						<a href={dashboard} className="pp-cta">{t("hero.dashboard")}</a>
					) : (
						<a href="/signup" className="pp-cta">{t("final.signUp")}</a>
					)}
					<a href={localize("/deadline-check")} className="pp-cta pp-cta--secondary">{t("final.check")}</a>
				</div>
			</div>
		</Section>
	);
}
