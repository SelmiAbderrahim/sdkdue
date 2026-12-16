import { initializeTheme } from "./components/theme-toggle";
import { SessionQueryBoundary } from "./components/auth/session-query-boundary";
import { KeepFocus } from "./components/public/keep-focus";
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/query-client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { HelmetProvider } from "react-helmet-async";

import i18n, { i18nReady } from "./i18n";
import "./styles/globals.css";
import { routeTree } from "./routeTree.gen";
import { PendingRoute } from "./components/ui/route-skeleton";
import { guardPendingMatchPromises } from "./lib/router-pending-guard";

initializeTheme();

// See lib/router-pending-guard: overlapping navigations must suspend, never blank the app.
const router = guardPendingMatchPromises(createRouter({
	routeTree,
	defaultPreload: "intent",
	// A route whose code or data takes longer than this shows a content-shaped
	// skeleton inside the app shell (sidebar and header stay mounted).
	defaultPendingComponent: PendingRoute,
	defaultPendingMs: 150,
	// No minimum display time: the skeleton disappears as soon as content is ready.
	defaultPendingMinMs: 0,
}));

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

const rootElement = document.getElementById("root");
if (!rootElement) {
	throw new Error("Root element #root not found");
}

// The first commit must not suspend: resolve the route's code and data and the
// locale files first, so React replaces the prerendered markup in one commit
// with identical content (no blank frame, no layout shift, no weaker head).
void Promise.all([i18nReady, router.load().catch(() => undefined)]).then(() => {
	const language = document.documentElement.dataset.initialLocale ?? i18n.language;
	// Every file asked for so far, the first route's included.
	if (!(i18n.options.ns as string[]).every(namespace => i18n.hasResourceBundle(language, namespace))) {
		const loading = document.getElementById("locale-loading");
		if (loading) {
			loading.textContent = ({
				en: "SDKDue could not load. Reload to try again.",
				ar: "تعذّر تحميل SDKDue. أعد تحميل الصفحة للمحاولة مجددًا.",
				fr: "Impossible de charger SDKDue. Rechargez la page pour réessayer.",
				de: "SDKDue konnte nicht geladen werden. Laden Sie die Seite erneut.",
				es: "No se pudo cargar SDKDue. Recarga la página para intentarlo de nuevo.",
			} as Record<string, string>)[language] ?? "SDKDue";
		}
		return;
	}
	createRoot(rootElement).render(
	<StrictMode>
		<Suspense fallback={<div role="status" className="grid min-h-dvh place-content-center p-4">SDKDue</div>}>
		<HelmetProvider>
			<QueryClientProvider client={queryClient}>
				<SessionQueryBoundary><KeepFocus><RouterProvider router={router} /></KeepFocus></SessionQueryBoundary>
			</QueryClientProvider>
		</HelmetProvider>
		</Suspense>
	</StrictMode>,
	);
});
