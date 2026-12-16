/**
 * Generic static renderer for build-time prerender.
 *
 * Renders any router-free React node to a static HTML string inside a
 * self-contained i18next instance (the page language's resources with English
 * as fallback, no HTTP backend) and a HelmetProvider, then returns the markup
 * and the captured react-helmet-async head (title, meta, canonical, hreflang,
 * OG/Twitter, JSON-LD). `prerender/entry.ts` injects both into the built HTML
 * shell. Helmet marks server tags with `data-rh`, so the client takes them
 * over on mount without duplicating them.
 *
 * @module prerender/render-route
 */

import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createInstance, type Resource } from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { HelmetProvider, type HelmetServerState } from "react-helmet-async";
import { numberInterpolation } from "@/lib/number-interpolation";
import { PagePathProvider } from "@/lib/page-path";

export interface RenderRouteOptions {
	/** i18n namespaces to load. */
	namespaces: string[];
	/** Default namespace. */
	defaultNS: string;
	/** Language to render. */
	language?: string;
	/** Resources keyed by language, then namespace (must include `en`). */
	resources: Record<string, Record<string, unknown>>;
	/** Canonical path of the page (for the language links). */
	path?: string;
}

export function renderRoute(
	node: ReactNode,
	{ namespaces, defaultNS, language = "en", resources, path = "/" }: RenderRouteOptions,
): { html: string; head: string } {
	const i18n = createInstance();
	void i18n.use(initReactI18next).init({
		lng: language,
		fallbackLng: "en",
		supportedLngs: Object.keys(resources),
		ns: namespaces,
		defaultNS,
		resources: resources as Resource,
		interpolation: numberInterpolation,
		react: { useSuspense: false },
		// Synchronous init so translations resolve during render.
		initImmediate: false,
	});

	const helmetContext: { helmet?: HelmetServerState } = {};
	const html = renderToStaticMarkup(
		<HelmetProvider context={helmetContext}>
			<I18nextProvider i18n={i18n}>
				<PagePathProvider value={path}>{node}</PagePathProvider>
			</I18nextProvider>
		</HelmetProvider>,
	);

	const helmet = helmetContext.helmet;
	const rawHead = helmet
		? [
				helmet.title.toString(),
				helmet.meta.toString(),
				helmet.link.toString(),
				helmet.script.toString(),
			]
				.filter(Boolean)
				.join("\n")
		: "";

	// react-helmet-async preserves React's camelCase `hrefLang` prop verbatim.
	// Emit the canonical lowercase `hreflang` so the prerendered source is
	// unambiguous to crawlers.
	const head = rawHead.replace(/\shrefLang=/g, " hreflang=");

	return { html, head };
}
