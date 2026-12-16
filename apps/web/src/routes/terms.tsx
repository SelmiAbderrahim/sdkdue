/**
 * `/terms` — the terms page (content in `components/legal/terms-page`, also
 * prerendered in every language by `prerender/routes`).
 *
 * @module routes/terms
 */

import { createFileRoute } from "@tanstack/react-router";

import { TermsPage } from "@/components/legal/terms-page";

export const Route = createFileRoute("/terms")({
	component: TermsPage,
});
