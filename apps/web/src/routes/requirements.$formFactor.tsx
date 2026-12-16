/**
 * `/requirements/$formFactor` — one form factor's rule (`phone-tablet`, `wear-os`, `android-tv`, `automotive`,
 * `xr`). Any other slug is the not-found page (nginx answers it with a real 404).
 *
 * @module routes/requirements.$formFactor
 */

import { createFileRoute } from "@tanstack/react-router";

import { MarketingNotFound } from "@/components/marketing/marketing-not-found";
import { FormFactorRequirementPage } from "@/components/requirements/form-factor-page";
import { formFactorFromSlug } from "@/lib/public-rules";
import { loadRouteNamespaces } from "@/lib/route-namespaces";

export const Route = createFileRoute("/requirements/$formFactor")({
	loader: () => loadRouteNamespaces(["requirements"]),
	component: RequirementRoute,
});

function RequirementRoute() {
	const { formFactor } = Route.useParams();
	const factor = formFactorFromSlug(formFactor);
	return factor ? <FormFactorRequirementPage formFactor={factor} /> : <MarketingNotFound />;
}
