import type { LiveGuide } from "../types";

/** The register of what the current view shows: filter the portfolio, open the export, choose a format, download. */
export const exportTheExceptionRegister: LiveGuide = {
	id: "export-the-exception-register",
	keywords: ["register", "export", "pdf", "client"],
	next: "record-an-extension",
	steps: [
		{ id: "portfolio", topicStep: "filter", target: "nav.portfolio", advanceOn: { type: "route", match: "/dashboard" }, nextAction: "click-target" },
		{ id: "empty", topicStep: "filter", target: "portfolio.empty", route: "/dashboard", advanceOn: { type: "manual" }, passWhenAbsent: true, endsWhenShown: true, shownWhen: "portfolioEmpty" },
		{ id: "filter", topicStep: "filter", target: "portfolio.filters", route: "/dashboard", advanceOn: { type: "manual" } },
		{ id: "open", topicStep: "open", target: "portfolio.export", opener: "portfolio.more", route: "/dashboard", advanceOn: { type: "appear", target: "register.format" }, nextAction: "click-target" },
		{ id: "format", topicStep: "format", target: "register.format", advanceOn: { type: "manual" } },
		{ id: "prepared-for", topicStep: "prepared-for", target: "register.prepared-for", advanceOn: { type: "manual" }, keyboard: true },
		{ id: "filters", topicStep: "prepared-for", target: "register.filters", advanceOn: { type: "manual" } },
		{ id: "download", topicStep: "download", target: "register.submit", commit: true, advanceOn: { type: "done", signal: "register-exported" }, needs: ["open"] },
	],
};
