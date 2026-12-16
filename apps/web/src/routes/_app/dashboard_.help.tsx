/**
 * Help index (`/dashboard/help`): the help topics and the way to reach support.
 *
 * @module routes/_app/dashboard_.help
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { HelpIndexPage } from "@/components/help/help-index";
import { validateHelpSearch } from "@/components/help/help-search";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/_app/dashboard_/help")({
	validateSearch: validateHelpSearch,
	loader: () => loadRouteNamespaces(["help"]),
	component: HelpRoute,
});

function HelpRoute() {
	const { q } = Route.useSearch();
	const navigate = useNavigate();
	// `?q=` follows the field, replacing the entry (no history step per key press); empty leaves the URL clean.
	return <HelpIndexPage q={q} onQueryChange={(value) => void navigate({ to: "/dashboard/help", search: validateHelpSearch({ q: value }), replace: true, resetScroll: false })} />;
}
