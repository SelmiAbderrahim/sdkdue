/**
 * The one SEO head for every public page (landing, marketing, legal).
 *
 * Emits the complete head contract of the public pages (`docs/frontend.md`)
 * for the page language: title, description, self-canonical, reciprocal
 * hreflang (five languages + `x-default`), Open Graph (with image size and
 * alt) and Twitter tags, robots, and one JSON-LD `@graph` with a `WebPage`
 * (`inLanguage`), its `BreadcrumbList`, an optional `FAQPage` (only questions
 * that are visible on the page) and any page-specific nodes. Every URL is the
 * canonical URL of the rendered language.
 *
 * @module components/marketing/marketing-seo
 */

import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";

import { SUPPORTED_LANGUAGES } from "@/lib/locales";
import { OG_IMAGE_URL, SITE_URL } from "@/lib/site";
import { OG_LOCALES, hreflangAlternates, isNonProductionOrigin, localizedPageUrl, usePageLanguage } from "@/lib/seo";

export interface MarketingBreadcrumb {
	name: string;
	/** Root-relative path, e.g. "/about" or "/". Localized automatically. */
	path: string;
}

export interface MarketingFaqEntry {
	q: string;
	a: string;
}

export type JsonLdNode = Record<string, unknown>;

export interface MarketingSeoProps {
	/** URL path of this page, e.g. "/about". Builds the canonical URL. */
	path: string;
	title: string;
	description: string;
	/** Breadcrumb trail; omitted on the home page. */
	breadcrumbs?: MarketingBreadcrumb[];
	/** Questions and answers that are rendered visibly on the page. */
	faq?: MarketingFaqEntry[];
	/** `WebPage` subtype for the page node (e.g. "AboutPage", "CollectionPage"). */
	pageType?: string;
	ogType?: "website" | "article";
	/** Page-specific JSON-LD nodes, added to the same `@graph`. */
	nodes?: JsonLdNode[];
	/** Extra head tags (e.g. a licence meta). */
	children?: React.ReactNode;
}

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** `@id` of the site-wide WebSite node. */
export const WEBSITE_ID = `${SITE_URL}/#website`;

export function MarketingSeo({ path, title, description, breadcrumbs = [], faq = [], pageType = "WebPage", ogType = "website", nodes = [], children }: MarketingSeoProps) {
	const { t } = useTranslation("common");
	const language = usePageLanguage();
	const canonical = localizedPageUrl(path, language);
	const nonProduction = isNonProductionOrigin();
	const imageAlt = t("common:seo.ogImageAlt");

	const breadcrumbList = breadcrumbs.length
		? {
				"@type": "BreadcrumbList",
				"@id": `${canonical}#breadcrumb`,
				itemListElement: breadcrumbs.map((crumb, index) => ({
					"@type": "ListItem",
					position: index + 1,
					name: crumb.name,
					item: localizedPageUrl(crumb.path, language),
				})),
			}
		: null;

	const graph: JsonLdNode[] = [
		{
			"@type": pageType,
			"@id": `${canonical}#webpage`,
			url: canonical,
			name: title,
			description,
			inLanguage: language,
			isPartOf: { "@id": WEBSITE_ID },
			...(breadcrumbList ? { breadcrumb: { "@id": breadcrumbList["@id"] } } : {}),
		},
		...(breadcrumbList ? [breadcrumbList] : []),
		...(faq.length
			? [{
					"@type": "FAQPage",
					"@id": `${canonical}#faq`,
					inLanguage: language,
					mainEntity: faq.map(item => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
				}]
			: []),
		...nodes,
	];

	return (
		<Helmet>
			<title>{title}</title>
			<meta name="description" content={description} />
			<link rel="canonical" href={canonical} />
			{hreflangAlternates(path).map(link => <link key={link.hrefLang} rel="alternate" hrefLang={link.hrefLang} href={link.href} />)}

			<meta property="og:type" content={ogType} />
			<meta property="og:site_name" content="SDKDue" />
			<meta property="og:title" content={title} />
			<meta property="og:description" content={description} />
			<meta property="og:url" content={canonical} />
			<meta property="og:image" content={OG_IMAGE_URL} />
			<meta property="og:image:width" content={String(OG_IMAGE_WIDTH)} />
			<meta property="og:image:height" content={String(OG_IMAGE_HEIGHT)} />
			<meta property="og:image:alt" content={imageAlt} />
			<meta property="og:locale" content={OG_LOCALES[language]} />
			{SUPPORTED_LANGUAGES.filter(code => code !== language).map(code => <meta key={code} property="og:locale:alternate" content={OG_LOCALES[code]} />)}

			<meta name="twitter:card" content="summary_large_image" />
			<meta name="twitter:title" content={title} />
			<meta name="twitter:description" content={description} />
			<meta name="twitter:image" content={OG_IMAGE_URL} />
			<meta name="twitter:image:alt" content={imageAlt} />

			<meta name="robots" content={nonProduction ? "noindex, nofollow" : "index, follow, max-image-preview:large"} />
			{children}

			<script type="application/ld+json">{JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>
		</Helmet>
	);
}
