/**
 * /dashboard/import: CSV import (template, upload or paste, preview, apply, result).
 *
 * @module routes/_app/dashboard_.import
 */

import { createFileRoute } from "@tanstack/react-router";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

import { ImportPage } from "@/components/import/import-page";

export const Route = createFileRoute("/_app/dashboard_/import")({
	loader: () => loadRouteNamespaces(["imports", "portfolio"]),
	component: ImportPage,
});
