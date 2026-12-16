import type { LiveGuide } from "../types";

/**
 * Create an API key (name, full access, create), copy its secret the one time it is shown, then the build-pipeline step
 * on the API docs page.
 */
export const pushFromCiWithAnApiKey: LiveGuide = {
	id: "push-from-ci-with-an-api-key",
	keywords: ["api-key", "ci", "pipeline", "token"],
	next: "export-the-exception-register",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.api-keys", advanceOn: { type: "route", match: "/dashboard/api-keys" }, nextAction: "click-target" },
		{ id: "create", topicStep: "create", target: "api-keys.create", route: "/dashboard/api-keys", advanceOn: { type: "appear", target: "api-key-dialog.name" }, nextAction: "click-target" },
		{ id: "name", topicStep: "create", target: "api-key-dialog.name", advanceOn: { type: "value", valid: "filled" }, keyboard: true },
		{ id: "scope", topicStep: "create", target: "api-key-dialog.scope", advanceOn: { type: "manual" }, allowOutside: true },
		{ id: "submit", topicStep: "create", target: "api-key-dialog.submit", commit: true, advanceOn: { type: "done", signal: "api-key-created" }, needs: ["name"] },
		{ id: "copy", topicStep: "copy", target: "api-key-dialog.secret", advanceOn: { type: "appear", target: "api-keys.list" }, needs: ["submit"] },
		{ id: "docs", topicStep: "pipeline", target: "api-keys.docs", route: "/dashboard/api-keys", advanceOn: { type: "route", match: "/dashboard/api-docs" }, nextAction: "click-target" },
		{ id: "pipeline", topicStep: "pipeline", target: "api-docs.ci-push", route: "/dashboard/api-docs", advanceOn: { type: "manual" } },
	],
};
