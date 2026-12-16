/**
 * The words of a Help topic's page, for the index filter. Kept out of `help-search.ts`, which the route
 * definition (entry chunk) imports for its search validator; only the lazy Help index needs this.
 *
 * @module components/help/help-body-text
 */

/**
 * The words of one topic's page: every string under the topic in the `help` words, with interpolation markers
 * and `<ui>` tags taken out, so the filter finds a topic by what its page says, in the reader's language.
 */
export function topicBodyText(words: unknown): string {
	const out: string[] = [];
	const walk = (value: unknown, depth: number) => {
		if (depth > 6) return;
		if (typeof value === "string") out.push(value.replace(/\{\{[^}]*\}\}/g, " ").replace(/<\/?[a-z]+>/gi, " "));
		else if (value && typeof value === "object") for (const child of Object.values(value)) walk(child, depth + 1);
	};
	walk(words, 0);
	return out.join(" ");
}
