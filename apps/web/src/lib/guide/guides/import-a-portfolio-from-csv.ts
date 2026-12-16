import type { LiveGuide } from "../types";

/** The CSV import: the template, the file or pasted text, a preview that writes nothing, apply, and the result. */
export const importAPortfolioFromCsv: LiveGuide = {
	id: "import-a-portfolio-from-csv",
	keywords: ["csv", "import", "bulk", "spreadsheet"],
	next: "read-a-deadline-status",
	steps: [
		{ id: "open", topicStep: "open", target: "nav.import", advanceOn: { type: "route", match: "/dashboard/import" }, nextAction: "click-target" },
		{ id: "template", topicStep: "template", target: "import.template", route: "/dashboard/import", advanceOn: { type: "manual" } },
		{ id: "file", topicStep: "file", target: "import.csv", route: "/dashboard/import", advanceOn: { type: "value", valid: "filled" }, keyboard: true },
		{ id: "preview", topicStep: "preview", target: "import.preview", route: "/dashboard/import", commit: true, advanceOn: { type: "done", signal: "import-previewed" }, needs: ["file"] },
		{ id: "review", topicStep: "preview", target: "import.review", route: "/dashboard/import", advanceOn: { type: "manual" }, needs: ["preview"] },
		{ id: "apply", topicStep: "apply", target: "import.apply", route: "/dashboard/import", commit: true, advanceOn: { type: "done", signal: "import-applied" }, needs: ["preview"] },
		{ id: "result", topicStep: "result", target: "import.result", route: "/dashboard/import", advanceOn: { type: "manual" }, needs: ["apply"] },
	],
};
