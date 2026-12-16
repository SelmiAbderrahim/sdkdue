/**
 * The faces drawn above the fold, preloaded so the first paint swaps at most once: the text face, its
 * semibold, and the display face of page titles. Arabic draws both with IBM Plex Sans Arabic.
 *
 * @module lib/font-preloads
 */

const LATIN = ["/fonts/ibm-plex-sans-latin-400-normal.woff2", "/fonts/ibm-plex-sans-latin-600-normal.woff2", "/fonts/newsreader-latin-500-normal.woff2"] as const;
const ARABIC = ["/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2", "/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2"] as const;

export function fontPreloads(language: string | undefined): readonly string[] {
	return (language ?? "en").split("-")[0] === "ar" ? ARABIC : LATIN;
}
