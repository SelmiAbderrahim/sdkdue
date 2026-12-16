/**
 * `/cookies` — the cookies page (content in `components/legal/cookies-page`, also
 * prerendered in every language by `prerender/routes`).
 *
 * @module routes/cookies
 */

import { createFileRoute } from "@tanstack/react-router";

import { CookiesPage } from "@/components/legal/cookies-page";

export const Route = createFileRoute("/cookies")({
	component: CookiesPage,
});
