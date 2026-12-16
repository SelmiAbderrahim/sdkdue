/**
 * Shared rendering for the legal pages: reads a section's `body` paragraphs, `items` list and closing `note` from
 * the `legal` namespace, fills in who operates this site, and renders the contact section every page ends with.
 *
 * @module components/legal/legal-content
 */

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { HOSTING_PROVIDER, OPERATOR, SUPPORT_EMAIL, countryName } from "@/lib/operator";
import { LegalList } from "./legal-section";

/** The values the legal texts name: the operator and its hosting provider, or neutral words where they are not set. */
export function useLegalValues(): Record<string, string> {
	const { t, i18n } = useTranslation("legal");
	const country = (value: string) => countryName(value, i18n.language);
	const inCountry = (value: string | undefined) => (value ? ` (${country(value)})` : "");
	return {
		operator: OPERATOR ? t("operator.details", { ...OPERATOR, country: country(OPERATOR.country) }) : t("operator.unnamed.agent"),
		operatorName: OPERATOR?.name ?? t("operator.unnamed.subject"),
		inCountry: inCountry(OPERATOR?.country),
		host: HOSTING_PROVIDER ? `${HOSTING_PROVIDER.name}${inCountry(HOSTING_PROVIDER.country)}` : t("operator.unnamed.host"),
	};
}

/** Paragraphs (`body`), bullet list (`items`), then the `note` of `<page>.sections.<id>`. */
export function sectionText(t: TFunction<"legal">, base: string, values: Record<string, string>): ReactNode {
	const body = t(`${base}.body`, { returnObjects: true, defaultValue: [], ...values }) as unknown;
	const items = t(`${base}.items`, { returnObjects: true, defaultValue: [], ...values }) as unknown;
	const note = t(`${base}.note`, { defaultValue: "", ...values });
	return (
		<>
			{Array.isArray(body) ? body.map((paragraph: string) => <p key={paragraph}>{paragraph}</p>) : null}
			{Array.isArray(items) && items.length > 0 ? <LegalList items={items as string[]} /> : null}
			{note ? <p>{note}</p> : null}
		</>
	);
}

/** The contact section: the operator and its address, or the notice that the operator has not added them. */
export function LegalContact({ page }: { page: "terms" | "privacy" | "cookies" }) {
	const { t } = useTranslation("legal");
	const values = useLegalValues();
	return (
		<>
			{OPERATOR ? sectionText(t, `${page}.sections.contact`, values) : <p data-operator-missing>{t("operator.notice")}</p>}
			{SUPPORT_EMAIL ? (
				<p>
					<a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary underline-offset-4 hover:underline">
						{SUPPORT_EMAIL}
					</a>
				</p>
			) : null}
		</>
	);
}
