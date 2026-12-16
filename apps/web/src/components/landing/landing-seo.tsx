/**
 * Landing-page SEO head: the shared `MarketingSeo` contract for `/` plus the
 * home-only JSON-LD — `WebSite`, `Organization` and the `SoftwareApplication` —
 * and the `FAQPage` of the questions shown on the page.
 *
 * @module components/landing/landing-seo
 */

import { useTranslation } from "react-i18next";

import { MarketingSeo, WEBSITE_ID, type JsonLdNode, type MarketingFaqEntry } from "@/components/marketing/marketing-seo";
import { OPERATOR, SUPPORT_EMAIL } from "@/lib/operator";
import { LOGO_URL, SITE_URL } from "@/lib/site";
import { usePageLanguage } from "@/lib/seo";

/** `faq`: the questions and answers the page renders visibly (`landingFaq`), so `FAQPage` holds nothing else. */
export function LandingSeo({ faq = [] }: { faq?: MarketingFaqEntry[] }) {
	const { t } = useTranslation("landing");
	const language = usePageLanguage();
	const title = t("meta.title");
	const description = t("meta.description");
	const home = `${SITE_URL}/`;

	const nodes: JsonLdNode[] = [
		{ "@type": "WebSite", "@id": WEBSITE_ID, name: "SDKDue", url: home, inLanguage: language, publisher: { "@id": `${home}#organization` } },
		{ "@type": "Organization", "@id": `${home}#organization`, name: "SDKDue", url: home, logo: LOGO_URL, ...(OPERATOR ? { legalName: OPERATOR.name } : {}), ...(SUPPORT_EMAIL ? { email: SUPPORT_EMAIL } : {}) },
		{
			"@type": "SoftwareApplication",
			"@id": `${home}#software`,
			name: "SDKDue",
			description,
			inLanguage: language,
			applicationCategory: "DeveloperApplication",
			operatingSystem: "Web",
			url: home,
		},
	];

	return <MarketingSeo path="/" title={title} description={description} faq={faq.map(({ q, a }) => ({ q, a }))} nodes={nodes} />;
}
