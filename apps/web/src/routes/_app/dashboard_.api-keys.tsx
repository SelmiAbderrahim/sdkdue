/**
 * API keys settings route. Manages keys for the public REST API.
 *
 * @module routes/_app/dashboard.api-keys
 */

import { loadRouteNamespaces } from "@/lib/route-namespaces";
import { createFileRoute } from "@tanstack/react-router";

import { ApiKeysManager } from "@/components/api-keys/api-keys-manager";

export const Route = createFileRoute("/_app/dashboard_/api-keys")({
	loader: () => loadRouteNamespaces(["apiKeys"]),
	component: ApiKeysPage,
});

function ApiKeysPage() {
	return <ApiKeysManager />;
}
