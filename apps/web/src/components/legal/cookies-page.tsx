/**
 * Cookie Policy page (`/cookies`). Content lives in the `legal` namespace; the
 * "types" section renders a table of every cookie and browser-storage key
 * SDKDue can set. Names and providers are code (they are identifiers, not
 * copy), purposes and durations are translated per row.
 *
 * @module components/legal/cookies-page
 */

import { useTranslation } from "react-i18next";

import {
	LegalPageLayout,
	type LegalSectionData,
} from "@/components/legal/legal-page-layout";
import { LegalContact, sectionText, useLegalValues } from "@/components/legal/legal-content";

export const COOKIES_SECTION_IDS = [
	"what",
	"types",
	"managing",
	"changes",
	"contact",
] as const;

/**
 * Every cookie and storage key, in the order shown. `legal-pages.test.tsx` keeps
 * the SDKDue names equal to the constants the code writes.
 */
export const COOKIE_ROWS = [
	{ id: "session", name: "better-auth.session_token", provider: "SDKDue" },
	{ id: "theme", name: "sdkdue-theme", provider: "SDKDue" },
	{ id: "language", name: "i18nextLng", provider: "SDKDue" },
	{ id: "guide", name: "sdkdue:guide:…", provider: "SDKDue" },
	{ id: "sidebar", name: "sdkdue-sidebar-collapsed", provider: "SDKDue" },
	{ id: "deadlineCheck", name: "sdkdue:deadline-check", provider: "SDKDue" },
] as const;

export function CookiesPage() {
	const { t } = useTranslation("legal");
	const values = useLegalValues();
	const headers = t("cookies.table.headers", { returnObjects: true, defaultValue: [] }) as unknown;

	const sections: LegalSectionData[] = COOKIES_SECTION_IDS.map((id) => ({
		id,
		title: t(`cookies.sections.${id}.title`),
		body: (
			<>
				{id === "contact" ? <LegalContact page="cookies" /> : sectionText(t, `cookies.sections.${id}`, values)}
				{id === "types" ? (
					<div role="region" tabIndex={0} aria-label={t("cookies.sections.types.title")} className="mt-2 max-h-[70dvh] overflow-auto rounded-lg border">
						<table className="w-full text-sm">
							<thead className="sticky top-0 bg-card">
								<tr className="border-b bg-muted/50">
									{(Array.isArray(headers) ? (headers as string[]) : []).map((header) => (
										<th scope="col" key={header} className="px-3 py-2 text-start font-medium text-foreground">
											{header}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{COOKIE_ROWS.map((row) => (
									<tr key={row.id} className="border-b last:border-0">
										<th scope="row" className="px-3 py-2 text-start align-top font-normal">
											<code dir="ltr" className="data break-all text-foreground">{row.name}</code>
										</th>
										<td className="px-3 py-2 align-top">{row.provider}</td>
										<td className="px-3 py-2 align-top">{t(`cookies.table.rows.${row.id}.purpose`)}</td>
										<td className="px-3 py-2 align-top">{t(`cookies.table.rows.${row.id}.duration`)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : null}
			</>
		),
	}));

	return (
		<LegalPageLayout
			slug="cookies"
			title={t("cookies.title")}
			metaTitle={t("cookies.meta.title")}
			metaDescription={t("cookies.meta.description")}
			tocLabel={t("toc")}
			intro={<p>{t("cookies.intro", values)}</p>}
			sections={sections}
		/>
	);
}
