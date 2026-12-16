/**
 * Prerender + sitemap manifest — the single source of truth for every static
 * route that is rendered to HTML at build time and listed in the sitemap.
 *
 * `entry.ts` renders each entry's `element` in every supported language (via
 * `renderRoute`): English at `dist/<path>/index.html` (landing →
 * `dist/index.html`), the others at `dist/<path>/index.<lng>.html`, which only
 * nginx can select from an exact `?lng=` value. The sitemap lists the same
 * manifest × languages, so the two can never drift.
 *
 * @module prerender/routes
 */

import type { ReactNode } from "react";

import { LandingPage } from "@/components/landing/landing-page";
import { CookiesPage } from "@/components/legal/cookies-page";
import { PrivacyPage } from "@/components/legal/privacy-page";
import { TermsPage } from "@/components/legal/terms-page";
import { DeadlineCheckPage } from "@/components/deadline-check/deadline-check-page";
import { GuideIndexPage } from "@/components/marketing/guide/guide-index-page";
import { GuideTopicPage } from "@/components/marketing/guide/guide-topic-page";
import { GUIDE_INDEX_PATH, guideTopicPath } from "@/lib/guide/public";
import { guideUiKeys } from "@/lib/guide/text";
import { GUIDE_TOPICS } from "@/lib/guide/topics";
import { FormFactorRequirementPage } from "@/components/requirements/form-factor-page";
import { RequirementsHubPage } from "@/components/requirements/requirements-hub-page";
import { FORM_FACTORS } from "@sdkdue/db/listing-constants";
import { FORM_FACTOR_SLUGS } from "@sdkdue/db/public-paths";
import { SUPPORTED_LANGUAGES } from "@/lib/locales";

export interface PrerenderRoute {
	/** URL path, e.g. "/" or "/guide" (no trailing slash). */
	path: string;
	/** React node to render (router-free). */
	element: ReactNode;
	namespaces: string[];
	defaultNS: string;
	/** Sitemap change frequency. */
	changefreq: string;
	/** Sitemap priority (0.0–1.0). */
	priority: number;
}

const LOCALE_FILES = import.meta.glob("../../public/locales/*/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;

/** Locale resources for `namespaces`, keyed by language then namespace (every supported language). */
export function localeResources(namespaces: string[]): Record<string, Record<string, unknown>> {
	return Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, Object.fromEntries(namespaces.map((namespace) => {
		const file = LOCALE_FILES[`../../public/locales/${language}/${namespace}.json`];
		if (!file) throw new Error(`[prerender] missing locales/${language}/${namespace}.json`);
		return [namespace, file];
	}))]));
}

// Every public page uses the public header/footer chrome (`landing`) and the
// shared head (`common`), in addition to its own namespace.
const legalNamespaces = ["legal", "landing", "common"];

/**
 * The guide pages' namespaces: their own two (loaded on demand in the app, never in `NAMESPACES`), the public chrome,
 * and every namespace a control marker of the English topics names (`<ui>portfolio:add</ui>` → `portfolio`), so each
 * control prints its own label in the page's language.
 */
function guideNamespaces(): string[] {
	const words = JSON.stringify(LOCALE_FILES["../../public/locales/en/guideTopics.json"] ?? {});
	const named = new Set([...words.matchAll(/<ui>[^<>]+<\/ui>/g)].flatMap((match) => guideUiKeys(match[0]).map((key) => key.split(":")[0]!)));
	return [...new Set(["guide", "guideTopics", "landing", "common", ...named])];
}
const guidePageNamespaces = guideNamespaces();

export const PRERENDER_ROUTES: PrerenderRoute[] = [
	{
		path: "/",
		element: <LandingPage />,
		namespaces: ["landing", "common", "requirements"],
		defaultNS: "landing",
		changefreq: "weekly",
		priority: 1.0,
	},
	{
		path: "/deadline-check",
		element: <DeadlineCheckPage />,
		namespaces: ["deadlineCheck", "landing", "common"],
		defaultNS: "deadlineCheck",
		changefreq: "monthly",
		priority: 0.9,
	},
	{
		path: "/requirements",
		element: <RequirementsHubPage />,
		namespaces: ["requirements", "landing", "common"],
		defaultNS: "requirements",
		changefreq: "monthly",
		priority: 0.8,
	},
	...FORM_FACTORS.map((formFactor) => ({
		path: `/requirements/${FORM_FACTOR_SLUGS[formFactor]}`,
		element: <FormFactorRequirementPage formFactor={formFactor} />,
		namespaces: ["requirements", "landing", "common"],
		defaultNS: "requirements",
		changefreq: "monthly",
		priority: 0.7,
	})),
	{
		path: GUIDE_INDEX_PATH,
		element: <GuideIndexPage />,
		namespaces: guidePageNamespaces,
		defaultNS: "guide",
		changefreq: "monthly",
		priority: 0.7,
	},
	...GUIDE_TOPICS.map((topic) => ({
		path: guideTopicPath(topic.id),
		element: <GuideTopicPage topic={topic} />,
		namespaces: guidePageNamespaces,
		defaultNS: "guideTopics",
		changefreq: "monthly",
		priority: 0.6,
	})),
	{ path: "/terms", element: <TermsPage />, namespaces: legalNamespaces, defaultNS: "legal", changefreq: "yearly", priority: 0.3 },
	{ path: "/privacy", element: <PrivacyPage />, namespaces: legalNamespaces, defaultNS: "legal", changefreq: "yearly", priority: 0.3 },
	{ path: "/cookies", element: <CookiesPage />, namespaces: legalNamespaces, defaultNS: "legal", changefreq: "yearly", priority: 0.3 },
];
