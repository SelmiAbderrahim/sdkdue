/**
 * `/requirements` — the rule per form factor, from the rule table (content in `components/requirements`, also
 * prerendered in every language by `prerender/routes`).
 *
 * @module routes/requirements.index
 */

import { createFileRoute } from "@tanstack/react-router";

import { RequirementsHubPage } from "@/components/requirements/requirements-hub-page";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/requirements/")({
	loader: () => loadRouteNamespaces(["requirements"]),
	component: RequirementsHubPage,
});
