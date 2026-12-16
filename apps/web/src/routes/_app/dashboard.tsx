/**
 * Portfolio — the signed-in home (`/dashboard`). Filters, sort, search and page are URL state with their
 * defaults left out; every change replaces the history entry.
 *
 * @module routes/_app/dashboard
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PortfolioPage } from "@/components/portfolio/portfolio-page";
import { cleanPortfolioSearch, validatePortfolioSearch, type PortfolioSearch } from "@/components/portfolio/portfolio-search";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/_app/dashboard")({
	validateSearch: validatePortfolioSearch,
	loader: () => loadRouteNamespaces(["portfolio"]),
	component: PortfolioRoute,
});

function PortfolioRoute() {
	const search = Route.useSearch();
	const navigate = useNavigate();
	const onSearchChange = (next: PortfolioSearch) => {
		void navigate({ to: "/dashboard", search: cleanPortfolioSearch(next), replace: true, resetScroll: false });
	};
	return <PortfolioPage search={search} onSearchChange={onSearchChange} />;
}
