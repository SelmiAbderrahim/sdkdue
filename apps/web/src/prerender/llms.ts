/**
 * Build-time llms.txt generator (https://llmstxt.org convention).
 *
 * Generated (not static) so the links track the deployment origin (`SITE_URL`),
 * the same reason `robots.txt`/`sitemap.xml` are generated. Emitted to
 * `dist/llms.txt` by `entry.ts`.
 *
 * @module prerender/llms
 */

import { GUIDE_INDEX_PATH, guideTopicPath } from "@/lib/guide/public";
import { GUIDE_TOPICS } from "@/lib/guide/topics";
import enGuide from "../../public/locales/en/guide.json";
import { FORM_FACTOR_SLUGS } from "@sdkdue/db/public-paths";

/** English names of the requirement pages (llms.txt is English, like its summary). */
const REQUIREMENT_PAGES: Record<(typeof FORM_FACTOR_SLUGS)[keyof typeof FORM_FACTOR_SLUGS], string> = {
	"phone-tablet": "Phones and tablets",
	"wear-os": "Wear OS",
	"android-tv": "Android TV",
	automotive: "Android Automotive OS",
	xr: "Android XR",
};

// Legal pages (prerendered in every language by `./routes`). Inlined (not
// imported) so this module — and its test — stay decoupled from the prerender
// route manifest and the React component graph it pulls in.
const LEGAL_PATHS = ["/terms", "/privacy", "/cookies"] as const;

/** The English title and summary of each guide topic (`guide:topics.<id>`). */
const GUIDE_COPY = (enGuide as { topics?: Record<string, { title?: string; summary?: string } | undefined> }).topics ?? {};

function capitalize(value: string): string {
	return value.charAt(0).toUpperCase() + value.slice(1);
}

export function buildLlmsTxt(siteUrl: string): string {
	return [
		"# SDKDue",
		"",
		"> SDKDue tracks Google Play target API level deadlines across an app portfolio.",
		"",
		"SDKDue is not affiliated with, endorsed by or sponsored by Google. Google Play and Android are trademarks of Google LLC.",
		"",
		"## Product",
		`- [SDKDue home](${siteUrl}/): what SDKDue is, with sign-up and sign-in.`,
		`- [Deadline check](${siteUrl}/deadline-check): enter up to three apps' form factor and target API level and see each one's status under the current rules, in the browser.`,
		"",
		"## Target API level requirements",
		`- [Requirements by form factor](${siteUrl}/requirements): the current Google Play target API level rule for each form factor, with source links and the date the rules were checked.`,
		...Object.values(FORM_FACTOR_SLUGS).map((slug) => `- [${REQUIREMENT_PAGES[slug]}](${siteUrl}/requirements/${slug})`),
		"",
		"## How-to guide",
		`- [How-to guide](${siteUrl}${GUIDE_INDEX_PATH}): every SDKDue task, step by step, grouped by what you want to do.`,
		...GUIDE_TOPICS.map((topic) => {
			const copy = GUIDE_COPY[topic.id];
			if (!copy?.title || !copy.summary) throw new Error(`Missing guide.topics.${topic.id}`);
			return `- [${copy.title}](${siteUrl}${guideTopicPath(topic.id)}): ${copy.summary}`;
		}),
		"",
		"## Legal",
		...LEGAL_PATHS.map(
			(legalPath) => `- [${capitalize(legalPath.slice(1))}](${siteUrl}${legalPath})`,
		),
		"",
	].join("\n");
}
