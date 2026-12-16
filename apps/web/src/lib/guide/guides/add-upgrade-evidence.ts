import type { LiveGuide } from "../types";

/** Add evidence that a target API was raised, on a listing's Evidence tab: kind, link or note, claimed level, add. */
export const addUpgradeEvidence: LiveGuide = {
	id: "add-upgrade-evidence",
	keywords: ["evidence", "pull-request", "target-api", "audit"],
	next: "export-the-exception-register",
	steps: [
		{ id: "empty", topicStep: "open", target: "portfolio.empty", route: "/dashboard", advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true, shownWhen: "portfolioEmpty" },
		{ id: "open", topicStep: "open", target: "portfolio.row-link", route: "/dashboard", advanceOn: { type: "route", match: "/dashboard/listings/:listingId" }, nextAction: "click-target" },
		{ id: "tab", topicStep: "tab", target: "listing.tab.evidence", route: "/dashboard/listings/:listingId", advanceOn: { type: "route", match: "/dashboard/listings/:listingId?tab=evidence" }, nextAction: "click-target" },
		{ id: "add", topicStep: "add", target: "evidence.add", route: "/dashboard/listings/:listingId?tab=evidence", advanceOn: { type: "appear", target: "evidence-form.kind" }, nextAction: "click-target" },
		{ id: "kind", topicStep: "details", target: "evidence-form.kind", advanceOn: { type: "manual" }, allowOutside: true },
		{ id: "link", topicStep: "details", target: "evidence-form.url", advanceOn: { type: "manual" }, keyboard: true },
		{ id: "level", topicStep: "details", target: "evidence-form.target-sdk", advanceOn: { type: "manual" }, keyboard: true, optional: true },
		{ id: "save", topicStep: "save", target: "evidence-form.submit", commit: true, advanceOn: { type: "done", signal: "evidence-added" }, needs: ["add"] },
	],
};
