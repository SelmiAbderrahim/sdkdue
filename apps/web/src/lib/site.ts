/**
 * Single source of truth for public site metadata.
 *
 * Used by the landing page, SEO head tags, JSON-LD and sitemap so
 * the canonical URL and locale list never drift apart.
 *
 * @module lib/site
 */

import { SUPPORTED_LANGUAGES } from "@/lib/locales";

/** Default canonical origin used when `VITE_APP_URL` is not set at build time. */
const DEFAULT_ORIGIN = "http://localhost:3620";

/**
 * Normalize a configured origin: trim whitespace and strip trailing slash(es).
 * Falls back to {@link DEFAULT_ORIGIN} when empty/undefined, so a build with no
 * `VITE_APP_URL` describes the local site of the quick start.
 */
export function normalizeOrigin(raw: string | undefined): string {
	const value = (raw ?? "").trim().replace(/\/+$/, "");
	return value || DEFAULT_ORIGIN;
}

/**
 * Canonical origin (no trailing slash). Drives canonical URLs, hreflang, OG,
 * the generated sitemap, and the generated robots.txt. A deployment
 * sets `VITE_APP_URL` to its own domain so every SEO surface tracks it.
 */
export const SITE_URL = normalizeOrigin(
	import.meta.env.VITE_APP_URL as string | undefined,
);

/**
 * Open Graph / Twitter share image (absolute URL), 1200x630.
 *
 * PNG, not the `og-image.svg` it is rendered from: Facebook, LinkedIn, Slack,
 * and X all refuse an SVG `og:image`, so the SVG produced no preview anywhere.
 * Regenerate with `make og-assets` after editing the SVG.
 */
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;

/**
 * Square brand logo (absolute URL), 512x512, for `Organization.logo` in JSON-LD.
 * Distinct from {@link OG_IMAGE_URL} — Google's org-logo guidance wants a
 * roughly square raster, not a wide social banner.
 */
export const LOGO_URL = `${SITE_URL}/logo-512.png`;

/** Locales that have a fully translated `landing` namespace. */
export const LANDING_LOCALES = SUPPORTED_LANGUAGES;

/**
 * Build the canonical URL for a locale. English is the default and uses the
 * bare origin; other locales are addressed with the `?lng=` query the i18next
 * detector understands, keeping a single prerendered route.
 */
export function localeUrl(locale: string): string {
	return locale === "en" ? `${SITE_URL}/` : `${SITE_URL}/?lng=${locale}`;
}
