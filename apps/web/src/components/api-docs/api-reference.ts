/**
 * The SDKDue REST API as the docs describe it: the routes of `apps/server/src/api/v1/router.ts` and
 * `portfolio-routes.ts`, their parameters and response shapes, and the CI step that pushes a release. The words
 * live in `apiKeys:docs.*`; names, paths and JSON stay as the API spells them.
 *
 * @module components/api-docs/api-reference
 */

import { EXAMPLE_VALUE_LISTS, exampleError, exampleJson, exampleResponse, type ExampleContext } from "@sdkdue/db/api-examples";
import { DEADLINE_STATUSES, FORM_FACTORS, TARGET_SOURCES } from "@sdkdue/db/listing-constants";

import { SITE_URL } from "@/lib/site";

/** Same origin as the app unless the deployment serves the API elsewhere (`VITE_SERVER_URL`). */
const configuredServer = String(import.meta.env.VITE_SERVER_URL ?? "").trim().replace(/\/+$/, "");
export const API_V1_BASE = `${configuredServer || SITE_URL}/api/v1`;

/** The form factor the CI example pushes; the path accepts every value of `FORM_FACTORS`. */
export const CI_FORM_FACTOR = FORM_FACTORS[0];

/**
 * A copy-ready CI step: `PUT /listings/{packageName}/targets/{formFactor}` with the target API and version code of
 * the bundle just released. The key is a CI secret (`$SDKDUE_API_KEY`), never a real value.
 */
export function ciSnippet(base: string = API_V1_BASE): string {
	return [
		"curl --fail-with-body -X PUT \\",
		`  "${base}/listings/$PACKAGE_NAME/targets/${CI_FORM_FACTOR}" \\`,
		'  -H "Authorization: Bearer $SDKDUE_API_KEY" \\',
		'  -H "Content-Type: application/json" \\',
		'  -d "{\\"targetSdk\\": $TARGET_SDK, \\"versionCode\\": $VERSION_CODE}"',
	].join("\n");
}

export type ApiParamKey =
	| "status"
	| "formFactor"
	| "client"
	| "developerAccountId"
	| "limit"
	| "offset"
	| "packageName"
	| "formFactorPath"
	| "targetSdk"
	| "versionCode"
	| "versionName"
	| "bundleDate"
	| "title";

export interface ApiParam {
	name: string;
	in: "query" | "path" | "body";
	/** The `apiKeys:docs.params.<key>` description. */
	key: ApiParamKey;
	required?: boolean;
}

export type ApiRouteId = "ping" | "listings" | "listing" | "target" | "policyRules" | "register";

export interface ApiRoute {
	id: ApiRouteId;
	method: "GET" | "PUT";
	path: string;
	/** `read`: any key; `full`: a key with full access (`requireApiAccess("full")`). */
	access: "read" | "full";
	params: readonly ApiParam[];
}

const filters: readonly ApiParam[] = [
	{ name: "status", in: "query", key: "status" },
	{ name: "formFactor", in: "query", key: "formFactor" },
	{ name: "client", in: "query", key: "client" },
	{ name: "developerAccountId", in: "query", key: "developerAccountId" },
];
const packageName: ApiParam = { name: "packageName", in: "path", key: "packageName", required: true };

export const API_ROUTES: readonly ApiRoute[] = [
	{ id: "ping", method: "GET", path: "/ping", access: "read", params: [] },
	{ id: "listings", method: "GET", path: "/listings", access: "read", params: [...filters, { name: "limit", in: "query", key: "limit" }, { name: "offset", in: "query", key: "offset" }] },
	{ id: "listing", method: "GET", path: "/listings/{packageName}", access: "read", params: [packageName] },
	{
		id: "target",
		method: "PUT",
		path: "/listings/{packageName}/targets/{formFactor}",
		access: "full",
		params: [
			packageName,
			{ name: "formFactor", in: "path", key: "formFactorPath", required: true },
			{ name: "targetSdk", in: "body", key: "targetSdk", required: true },
			{ name: "versionCode", in: "body", key: "versionCode" },
			{ name: "versionName", in: "body", key: "versionName" },
			{ name: "bundleDate", in: "body", key: "bundleDate" },
			{ name: "title", in: "body", key: "title" },
		],
	},
	{ id: "policyRules", method: "GET", path: "/policy-rules", access: "read", params: [] },
	{ id: "register", method: "GET", path: "/register", access: "read", params: filters },
];

/**
 * The response sample of a route: valid JSON from the typed example objects of `@sdkdue/db/api-examples`, with the
 * levels, dates and statuses of the reader's rule set.
 */
export const routeExample = (route: ApiRoute, context: ExampleContext): string => exampleJson(exampleResponse(route.id, context));

/** Parameters whose accepted values are a closed list, shown as chips under their meaning. */
export const PARAM_VALUES: Readonly<Partial<Record<ApiParamKey, readonly string[]>>> = {
	status: EXAMPLE_VALUE_LISTS.status,
	formFactor: EXAMPLE_VALUE_LISTS.formFactor,
	formFactorPath: EXAMPLE_VALUE_LISTS.formFactor,
};

/** The section anchors of the page, in reading order (the table of contents and the jump menu). */
export const routeSectionId = (id: ApiRouteId) => `route-${id}`;
export const API_DOC_SECTION_IDS: readonly string[] = ["base-url", "push-from-ci", ...API_ROUTES.map((route) => routeSectionId(route.id)), "listing-fields", "errors"];

/** The fields of a `Listing` in every response, in the order the API writes them. */
export const LISTING_FIELDS = ["packageName", "title", "client", "owner", "developerAccount", "archived", "status", "needsConfirmation", "targets"] as const;
export const TARGET_FIELDS = [
	"formFactor",
	"targetSdk",
	"versionCode",
	"versionName",
	"bundleDate",
	"source",
	"updatedAt",
	"status",
	"reason",
	"countsAs",
	"requiredSdk",
	"existingMinSdk",
	"governingDate",
	"days",
	"rule",
] as const;

/** Fields whose accepted values are a closed list, shown as one code chip each. */
export const FIELD_VALUES: Readonly<Record<string, readonly string[]>> = {
	"listingFields.status": DEADLINE_STATUSES,
	"targetFields.formFactor": FORM_FACTORS,
	"targetFields.source": TARGET_SOURCES,
	"targetFields.status": DEADLINE_STATUSES,
	"targetFields.countsAs": DEADLINE_STATUSES,
};

/** The body of an error, as its own block: a validation error, the only one with `details`. */
export const apiErrorExample = (messages: { message: string; field: string }) => exampleJson(exampleError(messages));

/** `API_ERROR_STATUS` in `apps/server/src/api/http.ts`. */
export const API_ERRORS = [
	["unauthorized", 401],
	["forbidden", 403],
	["not_found", 404],
	["limit_reached", 409],
	["validation_error", 422],
	["rate_limited", 429],
	["internal", 500],
	["service_unavailable", 503],
] as const;
