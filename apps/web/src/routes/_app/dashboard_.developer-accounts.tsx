/**
 * /dashboard/developer-accounts: the account's Play developer accounts (add, rename, remove).
 *
 * @module routes/_app/dashboard_.developer-accounts
 */

import { createFileRoute } from "@tanstack/react-router";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

import { DeveloperAccountsPage } from "@/components/settings/developer-accounts-page";

export const Route = createFileRoute("/_app/dashboard_/developer-accounts")({
	loader: () => loadRouteNamespaces(["settings"]),
	component: DeveloperAccountsPage,
});
