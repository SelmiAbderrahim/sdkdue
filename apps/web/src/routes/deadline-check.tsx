/**
 * `/deadline-check` — the public calculator (content in `components/deadline-check`, also prerendered in every
 * language by `prerender/routes`).
 *
 * @module routes/deadline-check
 */

import { createFileRoute } from "@tanstack/react-router";

import { DeadlineCheckPage } from "@/components/deadline-check/deadline-check-page";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/deadline-check")({
	loader: () => loadRouteNamespaces(["deadlineCheck"]),
	component: DeadlineCheckPage,
});
