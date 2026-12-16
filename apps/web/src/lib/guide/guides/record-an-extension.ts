import type { LiveGuide } from "../types";

/** Record an extension from Play Console on a listing's Extensions tab: rule, state, date, confirmation, save. */
export const recordAnExtension: LiveGuide = {
	id: "record-an-extension",
	keywords: ["extension", "play-console", "deadline", "approved"],
	next: "add-upgrade-evidence",
	steps: [
		{ id: "empty", topicStep: "open", target: "portfolio.empty", route: "/dashboard", advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true, shownWhen: "portfolioEmpty" },
		{ id: "open", topicStep: "open", target: "portfolio.row-link", route: "/dashboard", advanceOn: { type: "route", match: "/dashboard/listings/:listingId" }, nextAction: "click-target" },
		{ id: "tab", topicStep: "tab", target: "listing.tab.extensions", route: "/dashboard/listings/:listingId", advanceOn: { type: "route", match: "/dashboard/listings/:listingId?tab=extensions" }, nextAction: "click-target" },
		{ id: "add", topicStep: "add", target: "extensions.add", route: "/dashboard/listings/:listingId?tab=extensions", advanceOn: { type: "appear", target: "extension-form.state" }, nextAction: "click-target" },
		// Absent when the form factor has no published rule to extend (the dialog says so).
		{ id: "rule", topicStep: "details", target: "extension-form.rule", advanceOn: { type: "manual" }, allowOutside: true, passWhenAbsent: true, numberWith: "state" },
		{ id: "state", topicStep: "details", target: "extension-form.state", advanceOn: { type: "manual" }, allowOutside: true },
		// Only an approved extension has a date.
		{ id: "until", topicStep: "details", target: "extension-form.until", advanceOn: { type: "manual" }, allowOutside: true, passWhenAbsent: true, numberWith: "state" },
		{ id: "confirm", topicStep: "confirm", target: "extension-form.confirmed", advanceOn: { type: "manual" } },
		{ id: "save", topicStep: "save", target: "extension-form.submit", commit: true, advanceOn: { type: "done", signal: "extension-saved" }, needs: ["add"] },
	],
};
