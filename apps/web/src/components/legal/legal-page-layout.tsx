/**
 * Shared chrome for the legal pages (Terms, Privacy, Cookies).
 *
 * Wraps the document in the shared public layout with a minimal legal hero
 * (no horizon animation, mono "LEGAL" eyebrow and dates), sets the per-page
 * shared public SEO head (`MarketingSeo`: canonical, hreflang, social tags, BreadcrumbList),
 * and renders a table of contents (sticky beside the prose at ≥1100px) and
 * the supplied sections. Content
 * is data-driven: each route builds a `LegalSectionData[]` from the `legal`
 * namespace and passes it in. The "Last updated" date comes from
 * {@link LEGAL_LAST_UPDATED}, formatted for the page language.
 *
 * @module components/legal/legal-page-layout
 */

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Container } from "@/components/landing/primitives";
import { formatCalendarDate } from "@/lib/date-format";
import { PageHero } from "@/components/public/page-hero";
import { PublicLayout } from "@/components/public/public-layout";
import { MarketingSeo } from "@/components/marketing/marketing-seo";
import { LegalSection } from "./legal-section";

/** The date the legal texts last changed (`YYYY-MM-DD`). Change it with every edit of `legal.json`. */
export const LEGAL_LAST_UPDATED = "2026-12-16";

export interface LegalSectionData {
	id: string;
	title: string;
	body: ReactNode;
}

interface LegalPageLayoutProps {
	/** URL path without leading slash, e.g. `terms`. Builds the canonical URL. */
	slug: string;
	title: string;
	metaTitle: string;
	metaDescription: string;
	/** Label for the table-of-contents landmark. */
	tocLabel: string;
	intro?: ReactNode;
	sections: LegalSectionData[];
}

export function LegalPageLayout({
	slug,
	title,
	metaTitle,
	metaDescription,
	tocLabel,
	intro,
	sections,
}: LegalPageLayoutProps) {
	const { t, i18n } = useTranslation("legal");
	const lastUpdated = t("lastUpdated", { date: formatCalendarDate(LEGAL_LAST_UPDATED, i18n.language, { dateStyle: "long" }) });
	const pageTitle = `${metaTitle} | SDKDue`;
	return (
		<>
			<MarketingSeo
				path={`/${slug}`}
				title={pageTitle}
				description={metaDescription}
				ogType="article"
				breadcrumbs={[
					{ name: "SDKDue", path: "/" },
					{ name: title, path: `/${slug}` },
				]}
			/>

			<PublicLayout
				className="legal-document"
				hero={
					<PageHero
						variant="legal"
						eyebrow={t("eyebrow", "Legal")}
						title={title}
						meta={<span>{lastUpdated}</span>}
					/>
				}
			>
				<div className="pp-section [overflow-wrap:anywhere]">
					<Container>
						<div className="pp-legal">
							<nav aria-label={tocLabel} className="pp-legal-toc">
								<h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground" data-legal-toc-label>{tocLabel}</h2>
								<ol className="mt-3 grid gap-x-6 sm:grid-cols-2">
									{sections.map((section, index) => (
										<li key={section.id}>
											<a
												href={`#${section.id}`}
												className="flex min-h-11 items-center gap-3 border-b border-[var(--hairline)] text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
											>
												<span className="shrink-0 font-mono text-xs text-primary">{String(index + 1).padStart(2, "0")}</span>
												{section.title}
											</a>
										</li>
									))}
								</ol>
							</nav>

							<div className="min-w-0">
								{intro ? (
									<div className="space-y-3 text-base leading-[1.625] text-muted-foreground">
										{intro}
									</div>
								) : null}
								<div className="mt-10 space-y-10 first:mt-0">
									{sections.map((section) => (
										<LegalSection
											key={section.id}
											id={section.id}
											title={section.title}
										>
											{section.body}
										</LegalSection>
									))}
								</div>
							</div>
						</div>
					</Container>
				</div>
			</PublicLayout>
		</>
	);
}
