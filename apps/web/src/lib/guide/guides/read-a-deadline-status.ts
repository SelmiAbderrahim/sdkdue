import type { LiveGuide } from "../types";

/** Read-only: the status counts, the list's status column, a listing's header and targets, and the status help. */
export const readADeadlineStatus: LiveGuide = {
	id: "read-a-deadline-status",
	keywords: ["status", "deadline", "overdue", "target-api"],
	next: "record-an-extension",
	steps: [
		{ id: "portfolio", topicStep: "counts", target: "nav.portfolio", advanceOn: { type: "route", match: "/dashboard" }, nextAction: "click-target" },
		// An account without a listing has nothing to read yet: the guide says so and ends paused.
		{ id: "empty", topicStep: "counts", target: "portfolio.empty", route: "/dashboard", advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true, shownWhen: "portfolioEmpty" },
		{ id: "counts", topicStep: "counts", target: "portfolio.summary", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "column", topicStep: "column", target: "portfolio.row-status", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "open", topicStep: "open", target: "portfolio.row-link", route: "/dashboard", advanceOn: { type: "route", match: "/dashboard/listings/:listingId" }, nextAction: "click-target" },
		{ id: "header", topicStep: "header", target: "listing.header", route: "/dashboard/listings/:listingId", advanceOn: { type: "manual" } },
		{ id: "targets", topicStep: "targets", target: "listing.targets", route: "/dashboard/listings/:listingId", advanceOn: { type: "manual" } },
		{ id: "help", topicStep: "help", target: "listing.status-help", route: "/dashboard/listings/:listingId", advanceOn: { type: "route", match: "/dashboard/help/:topic" }, nextAction: "click-target" },
	],
};
