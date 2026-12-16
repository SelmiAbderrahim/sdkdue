/**
 * Pure transforms from the built `index.html` shell to the two document kinds
 * the prerender writes. Kept separate from `entry.ts` (which runs on import)
 * so they are unit-testable.
 *
 * @module prerender/template
 */

export const HTML_MARKER = "<!--app-html-->";
export const HEAD_MARKER = "<!--app-head-->";
const HTML_TAG = /<html lang="en">/;
/** Rules that hide `#root` until locale files load: app shells only. */
const APP_SHELL_STYLE = /\s*<style data-app-shell-style>[\s\S]*?<\/style>/;
const LOCALE_LOADING = /\s*<div id="locale-loading"[^>]*><span[^>]*><\/span><\/div>/;

function check(template: string): void {
	for (const marker of [HTML_MARKER, HEAD_MARKER]) if (!template.includes(marker)) throw new Error(`[prerender] template has no ${marker}`);
	if (!HTML_TAG.test(template)) throw new Error('[prerender] template has no <html lang="en">');
	if (!APP_SHELL_STYLE.test(template)) throw new Error("[prerender] template has no <style data-app-shell-style>");
}

/**
 * The stylesheets of the public layout (`components/public/public.css`) live in a lazy chunk that only JavaScript
 * would load: without them a prerendered page shows unstyled chrome (JavaScript off) or reflows when they arrive.
 * Every built stylesheet scoped under `.sdkdue-public` that the shell does not already link is linked by the
 * prerendered documents; Vite's preload skips a stylesheet that is already linked.
 */
export function publicStylesheets(template: string, files: readonly { href: string; css: string }[]): string[] {
	return files.filter((file) => file.css.includes(".sdkdue-public") && !template.includes(`href="${file.href}"`)).map((file) => file.href).sort();
}

/** A prerendered public document: language on `<html>`, content never hidden while scripts load. */
export function prerenderedDocument(template: string, { language, dir, head, html, styles = [] }: { language: string; dir: "ltr" | "rtl"; head: string; html: string; styles?: readonly string[] }): string {
	check(template);
	const links = styles.map((href) => `<link rel="stylesheet" crossorigin href="${href}">`).join("");
	return template
		.replace(HTML_TAG, `<html lang="${language}" dir="${dir}" data-prerendered="">`)
		.replace(APP_SHELL_STYLE, "")
		.replace(LOCALE_LOADING, "")
		.replace(HEAD_MARKER, () => `${links}${head}`)
		.replace(HTML_MARKER, () => html);
}

/** The SPA shell (`app.html` and the sign-in pages): #root stays hidden until the app paints. */
export function appShellDocument(template: string, { head, html }: { head: string; html: string }): string {
	check(template);
	const withTitle = /<title[\s>]/.test(head) ? head : `<title>SDKDue</title>${head ? `\n${head}` : ""}`;
	return template
		.replace('<div id="root"', '<div data-app-shell="true" id="root"')
		.replace(HEAD_MARKER, () => withTitle)
		.replace(HTML_MARKER, () => html);
}
