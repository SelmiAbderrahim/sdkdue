/**
 * Privacy Policy page (`/privacy`). Content lives in the `legal` namespace; the
 * cookies section links to the Cookie Policy.
 *
 * @module components/legal/privacy-page
 */

import { useTranslation } from "react-i18next";

import {
	LegalPageLayout,
	type LegalSectionData,
} from "@/components/legal/legal-page-layout";
import { LegalContact, sectionText, useLegalValues } from "@/components/legal/legal-content";
import { useLocalizedHref } from "@/lib/seo";

export const PRIVACY_SECTION_IDS = [
	"controller",
	"dataWeCollect",
	"notCollected",
	"howWeUse",
	"legalBases",
	"cookies",
	"sharing",
	"retention",
	"deletion",
	"yourRights",
	"security",
	"transfers",
	"children",
	"changes",
	"contact",
] as const;

export function PrivacyPage() {
	const { t } = useTranslation("legal");
	const values = useLegalValues();
	const localize = useLocalizedHref();
	const sections: LegalSectionData[] = PRIVACY_SECTION_IDS.map((id) => ({
		id,
		title: t(`privacy.sections.${id}.title`),
		body: (
			<>
				{id === "contact" ? <LegalContact page="privacy" /> : sectionText(t, `privacy.sections.${id}`, values)}
				{id === "cookies" ? (
					<p>
						<a href={localize("/cookies")} className="text-primary underline-offset-4 hover:underline">
							{t("privacy.sections.cookies.cookiesLink")}
						</a>
					</p>
				) : null}
			</>
		),
	}));

	return (
		<LegalPageLayout
			slug="privacy"
			title={t("privacy.title")}
			metaTitle={t("privacy.meta.title")}
			metaDescription={t("privacy.meta.description")}
			tocLabel={t("toc")}
			intro={<p>{t("privacy.intro", values)}</p>}
			sections={sections}
		/>
	);
}
