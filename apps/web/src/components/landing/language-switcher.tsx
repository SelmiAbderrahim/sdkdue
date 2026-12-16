/**
 * Language links for every public page: one `<a href>` per language version of
 * the current page (the page's hreflang alternates), so the switch is a real
 * navigation to a real document and crawlers find every alternate in the raw
 * HTML. The URL decides the language on public pages.
 *
 * @module components/landing/language-switcher
 */

import { useTranslation } from "react-i18next";

import { LanguageLinks } from "@/components/ui/language-links";
import { SUPPORTED_LANGUAGES } from "@/lib/locales";
import { usePagePath } from "@/lib/page-path";
import { localizedPageUrl, usePageLanguage } from "@/lib/seo";

export const LANGUAGE_LABELS: Record<string, string> = { en: "English", ar: "العربية", fr: "Français", de: "Deutsch", es: "Español" };

export function LanguageSwitcher({ className }: { className?: string }) {
	const { t } = useTranslation(["landing", "common"]);
	const language = usePageLanguage();
	const path = usePagePath();
	const links = SUPPORTED_LANGUAGES.map(code => ({ code, label: LANGUAGE_LABELS[code] ?? code, href: localizedPageUrl(path, code, "") }));
	return <LanguageLinks className={className} links={links} current={language} label={t("landing:nav.language", "Language")} />;
}
