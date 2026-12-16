/**
 * Public footer — centered wordmark over a hairline, then three columns: Product (the deadline check, the
 * requirements and the guide), Requirements (one page per form factor, named as in
 * the app) and Legal, with the operator's contact address and source code where they are set; the non-affiliation and customer-confirmation notices, the language links and the
 * copyright. Shared by every public page via `PublicLayout`. Every public link keeps the page language.
 *
 * @module components/public/public-footer
 */

import { useTranslation } from "react-i18next";
import { FORM_FACTORS } from "@sdkdue/db/listing-constants";
import { FORM_FACTOR_SLUGS } from "@sdkdue/db/public-paths";
import { useLocalizedHref } from "@/lib/seo";

import { SOURCE_REPOSITORY_URL, SUPPORT_EMAIL } from "@/lib/operator";
import { Container } from "@/components/landing/primitives";
import { LanguageSwitcher } from "@/components/landing/language-switcher";
import { WordmarkLink } from "./wordmark";

export const PRODUCT_LINKS: readonly { href: string; key: string }[] = [
	{ href: "/deadline-check", key: "deadlineCheck" },
	{ href: "/requirements", key: "requirements" },
	{ href: "/guide", key: "guide" },
];

/** One requirement page per form factor, in the order of `FORM_FACTORS`. */
export const REQUIREMENT_LINKS = FORM_FACTORS.map((formFactor) => ({ href: `/requirements/${FORM_FACTOR_SLUGS[formFactor]}`, formFactor }));

const LEGAL_LINKS = [
	{ href: "/terms", key: "terms" },
	{ href: "/privacy", key: "privacy" },
	{ href: "/cookies", key: "cookies" },
] as const;

export function PublicFooter() {
	const { t } = useTranslation(["landing", "common"]);
	const localize = useLocalizedHref();
	// Static year — kept out of render-time Date calls for prerender determinism.
	const year = "2026";

	const columns = [
		{ id: "product", heading: t("landing:footer.productHeading"), links: PRODUCT_LINKS.map((link) => ({ href: link.href, label: t(`landing:footer.product.${link.key}`)})) },
		{ id: "requirements", heading: t("landing:footer.requirementsHeading"), links: REQUIREMENT_LINKS.map((link) => ({ href: link.href, label: t(`common:formFactor.${link.formFactor}`) })) },
		{ id: "legal", heading: t("landing:footer.legalHeading"), links: [
			...LEGAL_LINKS.map((link) => ({ href: link.href as string, label: t(`landing:footer.legal.${link.key}`) })),
			...(SUPPORT_EMAIL ? [{ href: `mailto:${SUPPORT_EMAIL}`, label: t("landing:footer.legal.contact") }] : []),
			...(SOURCE_REPOSITORY_URL ? [{ href: SOURCE_REPOSITORY_URL, label: t("common:sourceCode") }] : []),
		] },
	];

	return (
		<footer className="pp-footer">
			<Container>
				<div className="pp-footer-brand">
					<WordmarkLink />
					<div className="pp-rule" aria-hidden />
					<p className="max-w-xs text-sm text-muted-foreground">{t("landing:footer.tagline")}</p>
				</div>

				<div className="pp-footer-grid" data-columns={columns.length}>
					{columns.map((column) => (
						<nav key={column.id} aria-label={column.heading} className="min-w-0" data-footer-column={column.id}>
							<h3>{column.heading}</h3>
							<ul>
								{column.links.map((link) => (
									<li key={link.href}>
										<a href={localize(link.href)}>{link.label}</a>
									</li>
								))}
							</ul>
						</nav>
					))}
				</div>

				<div className="mt-8 grid gap-2 text-center text-xs text-muted-foreground" data-notices>
					<p data-non-affiliation>{t("landing:footer.nonAffiliation")}</p>
					<p>{t("landing:footer.confirmation")}</p>
				</div>

				<div className="pp-footer-base">
					<p>{t("landing:footer.copyright", { year })}</p>
					<LanguageSwitcher />
				</div>
			</Container>
		</footer>
	);
}
