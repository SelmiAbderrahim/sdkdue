/**
 * `/requirements` — Google Play's target API level requirement for every form factor. The table, the "rules checked on" date and the source links come from the public rule set
 * (`usePublicRules`: the build-time snapshot, then the server's answer); the prose explains who the rule applies
 * to, exemptions, extensions and the yearly cycle without a single level or date of its own.
 *
 * Router-free and query-free: prerendered in every language by `prerender/routes`.
 *
 * @module components/requirements/requirements-hub-page
 */

import { useTranslation } from "react-i18next";

import { Section, SectionHeading } from "@/components/landing/primitives";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { PageHero } from "@/components/public/page-hero";
import { PublicFaq } from "@/components/public/public-faq";
import { PublicLayout } from "@/components/public/public-layout";
import { localToday, usePublicRules } from "@/lib/public-rules";

import { RuleSources } from "./rule-sources";
import { RuleTable } from "./rule-table";
import { useRuleDate } from "./rule-words";
import { Block, REQUIREMENTS_PATH, RequirementsBreadcrumbs, RequirementsCta } from "./requirements-parts";

/** The explanation blocks, in reading order (`hub.<key>.title` + `hub.<key>.body`). */
const EXPLAINERS = [
	{ key: "who", paragraphs: ["body1", "body2"] },
	{ key: "exemptions", paragraphs: ["body"] },
	{ key: "extensions", paragraphs: ["body1", "body2"] },
	{ key: "cycle", paragraphs: ["body1", "body2"] },
	{ key: "disagree", paragraphs: ["body"] },
] as const;

const FAQ_KEYS = ["what", "missed", "extension", "nextCycle", "decides"] as const;

export function RequirementsHubPage() {
	const { t } = useTranslation("requirements");
	const { rules, checkedOn } = usePublicRules();
	const today = localToday();
	const day = useRuleDate();

	const faq = FAQ_KEYS.map((key) => ({ id: key, q: t(`faq.${key}.q`), a: t(`faq.${key}.a`) }));
	const breadcrumbs = [
		{ name: t("breadcrumb.home"), path: "/" },
		{ name: t("breadcrumb.requirements"), path: REQUIREMENTS_PATH },
	];

	return (
		<>
			<MarketingSeo
				path={REQUIREMENTS_PATH}
				title={t("hub.meta.title")}
				description={t("hub.meta.description")}
				breadcrumbs={breadcrumbs}
				faq={faq.map(({ q, a }) => ({ q, a }))}
				pageType="CollectionPage"
			/>

			<PublicLayout
				hero={
					<>
						<RequirementsBreadcrumbs items={breadcrumbs} />
						<PageHero eyebrow={t("hub.eyebrow")} title={t("hub.h1")} subtitle={t("hub.lede")} />
					</>
				}
			>
				<Section className="!pt-6">
					<div className="flex flex-col gap-6">
						<SectionHeading align="start" title={t("hub.table.title")} subtitle={t("hub.table.lede")} />
						<RuleTable rules={rules} today={today} linkPages showSourcesWhenEmpty={false} />
						{checkedOn ? (
							<p className="text-sm text-muted-foreground" data-rules-checked>
								{t("checkedOn", { date: day(checkedOn) })}
							</p>
						) : null}
						<div className="flex flex-col gap-2">
							<h3 className="text-base font-medium text-foreground">{t("sources.title")}</h3>
							<p className="text-sm leading-6 text-muted-foreground">{t("sources.lede")}</p>
							<RuleSources rules={rules} />
						</div>
					</div>
				</Section>

				<Block labelledBy="requirements-how">
					<div className="flex flex-col gap-8">
						<SectionHeading align="start" id="requirements-how" title={t("hub.how.title")} />
						<div className="grid gap-4 md:grid-cols-2">
							{EXPLAINERS.map(({ key, paragraphs }) => (
								<article key={key} className="pp-card flex flex-col gap-3 p-6" data-explainer={key}>
									<h3 className="text-lg font-medium tracking-tight text-foreground">{t(`hub.${key}.title`)}</h3>
									{paragraphs.map((paragraph) => (
										<p key={paragraph} className="text-sm leading-7 text-muted-foreground">
											{t(`hub.${key}.${paragraph}`)}
										</p>
									))}
								</article>
							))}
						</div>
					</div>
				</Block>

				<RequirementsCta />

				<Block labelledBy="requirements-faq">
					<div className="mx-auto flex max-w-3xl flex-col gap-10">
						<SectionHeading align="start" id="requirements-faq" title={t("hub.faqTitle")} />
						<PublicFaq items={faq} />
					</div>
				</Block>
			</PublicLayout>
		</>
	);
}
