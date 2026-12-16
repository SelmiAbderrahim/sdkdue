/**
 * `/privacy` — the privacy page (content in `components/legal/privacy-page`, also
 * prerendered in every language by `prerender/routes`).
 *
 * @module routes/privacy
 */

import { createFileRoute } from "@tanstack/react-router";

import { PrivacyPage } from "@/components/legal/privacy-page";

export const Route = createFileRoute("/privacy")({
	component: PrivacyPage,
});
