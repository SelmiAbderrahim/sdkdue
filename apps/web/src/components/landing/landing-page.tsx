/**
 * Public home page (`/`): the problem, the rule as it stands (from the rule table), how
 * SDKDue works, the register as a real rendered sample, who it is for, the deadline check,
 * the questions and the closing call to action.
 *
 * Every API level and date on the page comes from `usePublicRules()` (the build-time snapshot, then the
 * server's answer); none is written in copy. Router-free and without React Query, so it prerenders.
 *
 * @module components/landing/landing-page
 */

import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { PageHero } from "@/components/public/page-hero";
import { PublicFaq } from "@/components/public/public-faq";
import { PublicLayout } from "@/components/public/public-layout";
import { useAccountLinks } from "@/components/public/masthead";
import { localToday, usePublicRules } from "@/lib/public-rules";
import { useLocalizedHref } from "@/lib/seo";
import { landingFaq } from "./landing-faq";
import { AudienceSection, DeadlineCheckBand, FinalCta, HowItWorksSection } from "./landing-sections";
import { LandingSeo } from "./landing-seo";
import { Section, SectionHeading } from "./primitives";
import { RegisterSample } from "./register-sample";
import { RuleNowSection } from "./rule-now-section";

export function LandingPage() {
	const { t } = useTranslation("landing");
	const localize = useLocalizedHref();
	const { signedIn, dashboard } = useAccountLinks();
	const { rules, checkedOn } = usePublicRules();
	const today = useMemo(() => localToday(), []);
	const faq = landingFaq((key, options) => t(key, options));
	return (
		<>
			<LandingSeo faq={faq} />
			<PublicLayout
				hero={
					<PageHero
						eyebrow={t("hero.eyebrow")}
						title={t("hero.title")}
						subtitle={t("hero.description")}
						actions={
							<>
								<a href={localize("/deadline-check")} className="pp-cta">
									{t("hero.check")}
									<ArrowRight aria-hidden className="pp-arrow" />
								</a>
								{signedIn ? (
									<a href={dashboard} className="pp-cta pp-cta--secondary">{t("hero.dashboard")}</a>
								) : (
									<a href="/signup" className="pp-cta pp-cta--secondary">{t("hero.signUp")}</a>
								)}
							</>
						}
					/>
				}
			>
				<RuleNowSection rules={rules} today={today} checkedOn={checkedOn} />
				<HowItWorksSection />
				<Section id="sample">
					<SectionHeading align="start" eyebrow={t("sample.eyebrow")} title={t("sample.title")} subtitle={t("sample.lede")} />
					<div className="mt-8">
						<RegisterSample rules={rules} today={today} />
					</div>
				</Section>
				<AudienceSection />
				<DeadlineCheckBand />
				<Section id="faq">
					<div className="mx-auto flex max-w-3xl flex-col gap-8">
						<SectionHeading align="start" title={t("faq.title")} />
						<PublicFaq items={faq} />
					</div>
				</Section>
				<FinalCta signedIn={signedIn} dashboard={dashboard} />
			</PublicLayout>
		</>
	);
}
