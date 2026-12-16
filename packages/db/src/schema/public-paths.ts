/**
 * Public marketing routes — the pages rendered inside the web app's
 * `PublicLayout`.
 *
 * Read by the web app (default theme, language by URL). The pre-paint script
 * `apps/web/locale-bootstrap.js` (inlined at build, it runs before any module
 * loads) carries an identical list; keep the two in sync (its test compares them).
 *
 * @module @sdkdue/db/public-paths
 */

import { GUIDE_TOPIC_IDS } from "./guide-ids";

/** URL slug of each form factor's requirement page (`/requirements/<slug>`). */
export const FORM_FACTOR_SLUGS = {
	phone_tablet: "phone-tablet",
	wear_os: "wear-os",
	android_tv: "android-tv",
	automotive: "automotive",
	xr: "xr",
} as const;

export const PUBLIC_PATHS: readonly string[] = [
	"/",
	"/deadline-check",
	"/requirements",
	...Object.values(FORM_FACTOR_SLUGS).map((slug) => `/requirements/${slug}`),
	// The how-to guide: its index and one page per topic. An unknown slug is a 404, never public.
	"/guide",
	...GUIDE_TOPIC_IDS.map((id) => `/guide/${id}`),
	"/terms",
	"/privacy",
	"/cookies",
];

const EXACT = PUBLIC_PATHS;

export function isPublicPath(pathname: string): boolean {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
	return EXACT.includes(path);
}
