/**
 * "The rule as it stands": the published rule per form factor from the rule table (`RuleTable`, shared with
 * the requirement pages), the date the rules were checked and the way to the requirement pages. An empty
 * table is shown by `RuleTable` as under verification, with Google's pages as the only source; no level or date is ever written here.
 *
 * `RuleTable` reads the `requirements` namespace, so the `/` route loads it with `landing`.
 *
 * @module components/landing/rule-now-section
 */

import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RuleTable } from "@/components/requirements/rule-table";
import type { PublicRule } from "@/lib/public-rules";
import { formatCalendarDate } from "@/lib/date-format";
import { useLocalizedHref, usePageLanguage } from "@/lib/seo";
import { Section, SectionHeading } from "./primitives";

export function RuleNowSection({ rules, today, checkedOn }: { rules: readonly PublicRule[]; today: string; checkedOn: string | null }) {
	const { t } = useTranslation("landing");
	const language = usePageLanguage();
	const localize = useLocalizedHref();
	return (
		<Section id="rule">
			<SectionHeading align="start" eyebrow={t("ruleNow.eyebrow")} title={t("ruleNow.title")} subtitle={t("ruleNow.lede")} />
			<div className="mt-8 grid gap-4">
				<RuleTable rules={rules} today={today} linkPages />
				{checkedOn ? <p className="text-sm text-muted-foreground" data-rules-checked>{t("ruleNow.checkedOn", { date: formatCalendarDate(checkedOn, language) })}</p> : null}
				<p>
					<a href={localize("/requirements")} className="pp-cta pp-cta--text">
						{t("ruleNow.more")}
						<ArrowRight aria-hidden className="pp-arrow" />
					</a>
				</p>
			</div>
		</Section>
	);
}
