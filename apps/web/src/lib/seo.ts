/**
 * Page-metadata and URL helpers shared by every public marketing route.
 *
 * One canonical URL per page and language: English is the bare path (also
 * `x-default`), every other language is the same path with `?lng=<code>`.
 * nginx serves a separate prerendered document for each exact `lng` value, so
 * each language version is a real document with its own self-canonical and
 * the same reciprocal hreflang set. Paths never end with a slash (the root is
 * `/`). See `docs/frontend.md`.
 *
 * @module lib/seo
 */

import { useTranslation } from "react-i18next";

import { isPublicPath } from "@/lib/public-paths";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/lib/locales";
import { SITE_URL } from "@/lib/site";

/** Search-result title budget (characters, brand included). */
export const TITLE_MIN = 30;
export const TITLE_MAX = 60;
/** Search-result description budget. */
export const META_DESCRIPTION_MIN = 110;
export const META_DESCRIPTION_MAX = 160;

/** Open Graph locale per supported language. */
export const OG_LOCALES: Record<SupportedLanguage, string> = { en: "en_US", ar: "ar_AR", fr: "fr_FR", de: "de_DE", es: "es_ES" };

/** Development hosts are never indexed (robots `noindex` and robots.txt `Disallow: /`). */
export function isNonProductionOrigin(origin = SITE_URL): boolean {
	return origin.includes("dev.");
}

/** An exact supported language code, else English. Regions and case variants are not language URLs. */
export function pageLanguage(value: string | null | undefined): SupportedLanguage {
	return (SUPPORTED_LANGUAGES as readonly string[]).includes(value ?? "") ? (value as SupportedLanguage) : "en";
}

/** Canonical path shape: no trailing slash except the root. */
export function canonicalPath(path: string): string {
	const clean = path.split(/[?#]/)[0] ?? "/";
	return clean.length > 1 ? clean.replace(/\/+$/, "") || "/" : "/";
}

/** Absolute canonical URL of `path` in `locale`. English is the bare path. */
export function localizedPageUrl(path: string, locale: string, origin = SITE_URL): string {
	const base = `${origin}${canonicalPath(path)}`;
	const language = pageLanguage(locale);
	return language === "en" ? base : `${base}?lng=${language}`;
}

/** hreflang alternates for every supported locale plus `x-default` (English). */
export function hreflangAlternates(path: string, origin = SITE_URL): { hrefLang: string; href: string }[] {
	return [
		...SUPPORTED_LANGUAGES.map(locale => ({ hrefLang: locale, href: localizedPageUrl(path, locale, origin) })),
		{ hrefLang: "x-default", href: localizedPageUrl(path, "en", origin) },
	];
}

/**
 * Keep an internal link in the current language. Only public marketing paths
 * carry `?lng=`; app, auth and external links are returned unchanged (the app
 * follows the stored preference). The hash stays last.
 */
export function localizedHref(href: string, locale: string): string {
	const language = pageLanguage(locale);
	if (language === "en" || !href.startsWith("/") || href.startsWith("//")) return href;
	const hashIndex = href.indexOf("#");
	const hash = hashIndex === -1 ? "" : href.slice(hashIndex);
	const withoutHash = hashIndex === -1 ? href : href.slice(0, hashIndex);
	const [path = "/", query = ""] = withoutHash.split("?");
	if (!isPublicPath(path)) return href;
	const params = new URLSearchParams(query);
	params.set("lng", language);
	return `${canonicalPath(path)}?${params.toString()}${hash}`;
}

/** The language a public page is rendered in. */
export function usePageLanguage(): SupportedLanguage {
	const { i18n } = useTranslation();
	return pageLanguage((i18n?.resolvedLanguage ?? i18n?.language ?? "en").split("-")[0]);
}

/** `localizedHref` bound to the page language. */
export function useLocalizedHref(): (href: string) => string {
	const language = usePageLanguage();
	return (href: string) => localizedHref(href, language);
}
