/**
 * URL state of the Help index: `?q=`, the filter over topic titles and summaries. Trimmed,
 * at most `HELP_QUERY_MAX` characters, and left out when empty.
 *
 * @module components/help/help-search
 */

export const HELP_QUERY_MAX = 100;

export interface HelpSearch {
	q?: string;
}

export function validateHelpSearch(search: Record<string, unknown>): HelpSearch {
	const raw = typeof search.q === "string" ? search.q.replace(/\s+/g, " ").trim().slice(0, HELP_QUERY_MAX) : "";
	return raw ? { q: raw } : {};
}

/** Lower case without accents, for a match that ignores case and diacritics in every language. */
export function foldForSearch(value: string): string {
	return value.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase();
}

/** Every word of the query appears in the text, in any order. */
export function matchesHelpQuery(text: string, query: string | undefined): boolean {
	if (!query) return true;
	const haystack = foldForSearch(text);
	return foldForSearch(query).split(" ").filter(Boolean).every((word) => haystack.includes(word));
}
