/**
 * `/guide/$slug` — one topic of the public how-to guide. Not nested under the index (the
 * `guide_` segment). Every topic of this build is prerendered in every language; an unknown slug renders the not-found page, which nginx serves as a real 404.
 *
 * @module routes/guide_.$slug
 */
import { createFileRoute } from "@tanstack/react-router";

import { GuideTopicPage } from "@/components/marketing/guide/guide-topic-page";
import { MarketingNotFound } from "@/components/marketing/marketing-not-found";
import i18n, { i18nReady } from "@/i18n";
import { guideTopicById } from "@/lib/guide/topics";

export const Route = createFileRoute("/guide_/$slug")({
	// A route's loader stays in the entry chunk: the words load through a dynamic import.
	loader: () => i18nReady.then(() => import("@/lib/guide/page-words")).then((words) => words.loadGuidePageWords(i18n)),
	component: GuideTopicRoute,
});

function GuideTopicRoute() {
	const { slug } = Route.useParams();
	const topic = guideTopicById(slug);
	if (!topic) return <MarketingNotFound />;
	return <GuideTopicPage topic={topic} />;
}
