import i18n from "@/i18n";

/**
 * Locale namespaces that only one route group reads. They are not in `NAMESPACES`, so the
 * dashboard's first load does not fetch them; the route's loader fetches them before it renders, so nothing
 * suspends mid-page and the pending skeleton covers the wait.
 */
export const ROUTE_NAMESPACES = ["apiKeys", "channels", "portfolio", "listing", "imports", "settings", "help", "deadlineCheck", "requirements"] as const;
export type RouteNamespace = (typeof ROUTE_NAMESPACES)[number];

export async function loadRouteNamespaces(namespaces: readonly RouteNamespace[]): Promise<void> {
	await i18n.loadNamespaces([...namespaces]);
	// i18next never asks again for a file it failed to get, but a later visit to the page must.
	const missing = namespaces.filter((namespace) => !i18n.languages?.some((lng) => i18n.hasResourceBundle(lng, namespace)));
	if (missing.length && i18n.languages) await i18n.reloadResources(i18n.languages, missing);
}
