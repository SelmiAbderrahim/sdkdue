/**
 * The dashboard's navigation lists, in one place: the sidebar and the drawer (`routes/_app.tsx`) render
 * them, and the shell skeleton (`components/ui/route-skeleton.tsx`) draws one placeholder per link in the same groups,
 * so the two can never drift. Keys and paths only: the icons are mapped in `_app.tsx`. The skeleton (in the entry chunk)
 * reads only the group sizes from `app-navigation-shape.ts`, which `app-navigation-shape.test.ts` holds equal to these
 * lists.
 *
 * @module components/app-navigation
 */

export type ProductNavGroup = "workspaceGroup" | "settingsGroup" | "developersGroup";

/** The product's sidebar: the portfolio and its inputs, the settings that act on it, then the developer tools. */
export const PRODUCT_NAV = [
	{ group: "workspaceGroup", items: [
		{ to: "/dashboard", key: "portfolio",
			guide: "nav.portfolio", // guide-target
		},
		{ to: "/dashboard/import", key: "import",
			guide: "nav.import", // guide-target
		},
		{ to: "/dashboard/developer-accounts", key: "developerAccounts" },
	] },
	{ group: "settingsGroup", items: [
		{ to: "/dashboard/settings/reminders", key: "reminders",
			guide: "nav.reminders", // guide-target
		},
		{ to: "/dashboard/settings/channels", key: "channels",
			guide: "nav.channels", // guide-target
		},
	] },
	// API keys and the API docs are their own group, not settings.
	{ group: "developersGroup", items: [
		{ to: "/dashboard/api-keys", key: "apiKeys",
			guide: "nav.api-keys", // guide-target
		},
		{ to: "/dashboard/api-docs", key: "apiDocs" },
	] },
] as const satisfies ReadonlyArray<{ group: ProductNavGroup; items: ReadonlyArray<{ to: string; key: string; guide?: string }> }>;

export type ProductNavKey = (typeof PRODUCT_NAV)[number]["items"][number]["key"];

/** The Account group under the product groups, in order. Support only where this deployment has a support inbox. */
export const ACCOUNT_NAV = [
	{ key: "help", always: true },
	{ key: "support", always: false },
] as const satisfies ReadonlyArray<{ key: string; always: boolean }>;
