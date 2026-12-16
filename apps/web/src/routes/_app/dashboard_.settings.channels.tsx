/**
 * Notification channels route (`/dashboard/settings/channels`).
 *
 * @module routes/_app/dashboard_.settings.channels
 */

import { loadRouteNamespaces } from "@/lib/route-namespaces";
import { createFileRoute } from "@tanstack/react-router";

import { ChannelsPage } from "@/components/channels/channels-page";

export const Route = createFileRoute("/_app/dashboard_/settings/channels")({
	loader: () => loadRouteNamespaces(["channels"]),
	component: ChannelsPage,
});
