/**
 * The canonical path of the public page being rendered.
 *
 * Prerendered pages are router-free, so components that need their own URL
 * (the language links) read it here: the prerender step provides the manifest
 * path, the browser falls back to `location.pathname`.
 *
 * @module lib/page-path
 */

import { createContext, useContext } from "react";

import { canonicalPath } from "@/lib/seo";

const PagePathContext = createContext<string | null>(null);

export const PagePathProvider = PagePathContext.Provider;

export function usePagePath(): string {
	const provided = useContext(PagePathContext);
	if (provided) return provided;
	return canonicalPath(typeof window === "undefined" ? "/" : window.location.pathname);
}
