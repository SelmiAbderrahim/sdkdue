/**
 * `/guide` — the public how-to guide's index. Prerendered in every language
 * (`prerender/routes`); the loader loads the `guide` and `guideTopics` namespaces (outside `NAMESPACES`, through
 * `loadGuideWords`) before the first commit, so the app replaces the prerendered markup with an identical page.
 *
 * @module routes/guide
 */
import { createFileRoute } from "@tanstack/react-router";

import { GuideIndexPage } from "@/components/marketing/guide/guide-index-page";
import i18n, { i18nReady } from "@/i18n";

export const Route = createFileRoute("/guide")({
	// A route's loader stays in the entry chunk: the words load through a dynamic import.
	loader: () => i18nReady.then(() => import("@/lib/guide/page-words")).then((words) => words.loadGuidePageWords(i18n)),
	component: GuideIndexPage,
});
