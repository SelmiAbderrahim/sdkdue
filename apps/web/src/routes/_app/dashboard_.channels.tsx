/**
 * The channels page moved under settings; old links and bookmarks land there.
 *
 * @module routes/_app/dashboard_.channels
 */

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/dashboard_/channels")({
	beforeLoad: () => {
		throw redirect({ to: "/dashboard/settings/channels", replace: true });
	},
});
