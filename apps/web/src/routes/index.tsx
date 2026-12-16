import { createFileRoute } from "@tanstack/react-router";

import { LandingPage } from "@/components/landing/landing-page";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

// The rule table on the landing page speaks the `requirements` namespace.
export const Route = createFileRoute("/")({
	loader: () => loadRouteNamespaces(["requirements"]),
	component: LandingPage,
});
