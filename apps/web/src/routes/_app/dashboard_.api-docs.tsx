/**
 * `/dashboard/api-docs`: the SDKDue REST API reference and the CI step that pushes a release.
 *
 * @module routes/_app/dashboard_.api-docs
 */

import { createFileRoute } from "@tanstack/react-router";

import { ApiDocsPage } from "@/components/api-docs/api-docs-page";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/_app/dashboard_/api-docs")({
	loader: () => loadRouteNamespaces(["apiKeys"]),
	component: ApiDocsPage,
});
