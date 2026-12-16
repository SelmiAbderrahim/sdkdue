/**
 * One help page (`/dashboard/help/$topic`); an unknown topic is the shared not-found page. The CI page shows the
 * API's CI step, whose words are in `apiKeys`.
 *
 * @module routes/_app/dashboard_.help_.$topic
 */

import { createFileRoute } from "@tanstack/react-router";

import { HelpTopicPage } from "@/components/help/help-topic-page";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/_app/dashboard_/help_/$topic")({
	loader: () => loadRouteNamespaces(["help", "apiKeys"]),
	component: HelpTopicRoute,
});

function HelpTopicRoute() {
	const { topic } = Route.useParams();
	return <HelpTopicPage topic={topic} />;
}
