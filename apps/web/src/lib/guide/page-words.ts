// The words a public guide page draws: the guide's two namespaces (`loadGuideWords`) and every
// namespace a control marker of the topics names (`<ui>portfolio:add</ui>` → `portfolio`), so a control prints its own
// label in the reader's language on the first commit, as in the prerendered page. Reached from the `/guide` routes'
// loaders through a dynamic import only: never from an eagerly loaded module.
import type { i18n as I18n } from "i18next";
import { guideUiKeys } from "./text";
import { loadGuideWords } from "./words";

/** The namespaces the topics' control markers name, from the loaded `guideTopics` words (English as the fallback). */
export function guideMarkerNamespaces(i18n: I18n): string[] {
	const language = i18n.resolvedLanguage ?? i18n.language ?? "en";
	const words = JSON.stringify(i18n.getResourceBundle(language, "guideTopics") ?? i18n.getResourceBundle("en", "guideTopics") ?? {});
	return [...new Set([...words.matchAll(/<ui>[^<>]+<\/ui>/g)].flatMap((match) => guideUiKeys(match[0]).map((key) => key.split(":")[0]!)))];
}

export async function loadGuidePageWords(i18n: I18n): Promise<void> {
	await loadGuideWords(i18n);
	const namespaces = guideMarkerNamespaces(i18n);
	if (namespaces.length) await i18n.loadNamespaces(namespaces);
}
