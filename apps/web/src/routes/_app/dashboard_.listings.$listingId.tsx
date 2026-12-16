/**
 * /dashboard/listings/$listingId: one listing's detail. The tab (`?tab=`, Overview by default) and the
 * history page (`?page=`, 1 by default) live in the URL with their defaults left out.
 *
 * @module routes/_app/dashboard_.listings.$listingId
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { ListingDetailPage } from "@/components/listing/listing-detail-page";
import { validateListingSearch, type ListingSearch } from "@/components/listing/listing-search";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/_app/dashboard_/listings/$listingId")({
	loader: () => loadRouteNamespaces(["portfolio", "listing"]),
	validateSearch: validateListingSearch,
	component: ListingPage,
});

function ListingPage() {
	const { listingId } = Route.useParams();
	const { tab, page } = Route.useSearch();
	const navigate = useNavigate();
	const changeSearch = (search: ListingSearch) => {
		void navigate({ to: "/dashboard/listings/$listingId", params: { listingId }, search, replace: true, resetScroll: false });
	};
	return (
		<ListingDetailPage
			listingId={listingId}
			tab={tab ?? "overview"}
			page={page ?? 1}
			onSearchChange={changeSearch}
			onRemoved={() => void navigate({ to: "/dashboard" })}
		/>
	);
}
