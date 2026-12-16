/**
 * Terms of Service page (`/terms`). Content lives in the `legal` namespace; this
 * route maps an ordered list of section ids onto the shared legal layout.
 *
 * @module components/legal/terms-page
 */

import { useTranslation } from "react-i18next";

import {
	LegalPageLayout,
	type LegalSectionData,
} from "@/components/legal/legal-page-layout";
import { LegalContact, sectionText, useLegalValues } from "@/components/legal/legal-content";

export const TERMS_SECTION_IDS = [
	"acceptance",
	"service",
	"statuses",
	"accounts",
	"apiKeys",
	"acceptableUse",
	"yourContent",
	"thirdParty",
	"availability",
	"disclaimers",
	"liability",
	"termination",
	"trademarks",
	"changes",
	"governingLaw",
	"contact",
] as const;

export function TermsPage() {
	const { t } = useTranslation("legal");
	const values = useLegalValues();
	const sections: LegalSectionData[] = TERMS_SECTION_IDS.map((id) => ({
		id,
		title: t(`terms.sections.${id}.title`),
		body: (
			<>
				{id === "contact" ? <LegalContact page="terms" /> : sectionText(t, `terms.sections.${id}`, values)}
			</>
		),
	}));

	return (
		<LegalPageLayout
			slug="terms"
			title={t("terms.title")}
			metaTitle={t("terms.meta.title")}
			metaDescription={t("terms.meta.description")}
			tocLabel={t("toc")}
			intro={<p>{t("terms.intro", values)}</p>}
			sections={sections}
		/>
	);
}
