import type { LiveGuide } from "../types";

/** Add a listing: the add dialog's title, package name and target API, "Add listing", then its status in the list. */
export const addYourFirstListing: LiveGuide = {
	id: "add-your-first-listing",
	keywords: ["listing", "first", "package", "create"],
	next: "read-a-deadline-status",
	steps: [
		// The sentence follows the page: an empty portfolio offers the button in the setup list or
		// its own empty state, a filled one at the top of the list.
		{ id: "open", topicStep: "open", target: "portfolio.add", route: "/dashboard", advanceOn: { type: "appear", target: "listing-form.title" }, nextAction: "click-target", variants: { present: "portfolio.empty" } },
		{ id: "title", topicStep: "details", target: "listing-form.title", advanceOn: { type: "value", valid: "filled" }, keyboard: true },
		{ id: "package", topicStep: "details", target: "listing-form.package", advanceOn: { type: "value", valid: "filled" }, keyboard: true },
		// A listing may be saved without a form factor (it shows as unverified): nothing to show when none is added.
		{ id: "target-sdk", topicStep: "form-factors", target: "listing-form.target-sdk", advanceOn: { type: "manual" }, passWhenAbsent: true, numberWith: "package" },
		{ id: "add", topicStep: "add", target: "listing-form.submit", commit: true, advanceOn: { type: "done", signal: "listing-created" }, needs: ["title", "package"] },
		{ id: "result", topicStep: "result", target: "portfolio.row-status", route: "/dashboard", advanceOn: { type: "manual" }, needs: ["add"] },
	],
};
