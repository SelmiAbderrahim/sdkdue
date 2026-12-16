/**
 * Build-time robots.txt generator.
 *
 * Generated (not static) so the `Sitemap:` line always matches the deployment
 * origin (`SITE_URL`, driven by `VITE_APP_URL`) — the same reason `sitemap.xml`
 * is generated. The rules allow everything and disallow only the
 * authenticated app and the API. Pages that rely on `noindex` (sign-in) are NOT disallowed — a blocked page's `noindex` is never read — and
 * `/assets/` and `/locales/` stay crawlable so pages render. Every group repeats
 * the Disallow lines (a crawler obeys only its most specific group), and the
 * file ends with the absolute `Sitemap:` line. Emitted by `entry.ts`.
 *
 * @module prerender/robots
 */

/** AI / answer-engine crawlers we explicitly allow. */
const AI_CRAWLERS = [
	"GPTBot",
	"OAI-SearchBot",
	"ChatGPT-User",
	"PerplexityBot",
	"ClaudeBot",
	"Claude-Web",
	"Google-Extended",
	"Applebot-Extended",
	"Bingbot",
	"Googlebot",
];

/** Authenticated surfaces and the API: never crawled. */
export const DISALLOW = ["/dashboard", "/api/"];

export function buildRobots(siteUrl: string): string {
	const nonProduction = siteUrl.includes("dev.");
	const rules = nonProduction ? ["Disallow: /"] : ["Allow: /", ...DISALLOW.map((path) => `Disallow: ${path}`)];
	const lines = [
		"# SDKDue — robots.txt",
		`# Target API deadline tracking for Google Play portfolios. ${siteUrl}`,
		"",
		"User-agent: *",
		...rules,
		"",
		"# --- AI / answer-engine crawlers (explicitly allowed, same rules) ---",
	];
	for (const bot of AI_CRAWLERS) {
		lines.push("", `User-agent: ${bot}`, ...rules);
	}
	lines.push("", `Sitemap: ${siteUrl}/sitemap.xml`, "");
	return lines.join("\n");
}
