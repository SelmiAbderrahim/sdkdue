import { describe, expect, it } from "vitest";
import { LIVE_GUIDE_IDS } from "@sdkdue/db/guide-ids";
import type { LiveGuide } from "./types";
import { GUIDE_ROUTE_SUGGESTIONS, guideIsPast, stepFactHolds, suggestGuides, type GuideFacts } from "./facts";
import { fixtureGuides, fixtureId } from "@/test/guide-fixtures/ids";

const guide = (id: string): LiveGuide => ({ id: fixtureId(id), keywords: [], steps: [] });
const guides = {
	"add-an-item": guide("add-an-item"),
	"set-a-default-channel": guide("set-a-default-channel"),
	"change-a-plan": guide("change-a-plan"),
	"set-up-billing": guide("set-up-billing"),
	"read-an-item": guide("read-an-item"),
	"post-an-update": guide("post-an-update"),
};
const available = fixtureGuides(guides);
const facts = (over: Partial<GuideFacts> = {}): GuideFacts => over;
const routes: typeof GUIDE_ROUTE_SUGGESTIONS = [
	{ match: ({ pathname }) => pathname.startsWith("/dashboard/plans"), guides: ["change-a-plan", "set-up-billing", "not-a-guide"].map(fixtureId) },
	{ match: ({ pathname }) => pathname.startsWith("/dashboard"), guides: ["add-an-item", "set-a-default-channel", "add-an-item", "read-an-item", "post-an-update"].map(fixtureId) },
];
const plans = { pathname: "/dashboard/plans" };

describe("what the picker suggests", () => {
	it("suggests nothing without a location, and only guides that exist", () => {
		expect(suggestGuides(facts(), available, [], plans)).toEqual([]);
		expect(suggestGuides(facts(), available, [], undefined, routes)).toEqual([]);
	});

	it("names only live guides of this build, at most three per screen, from the route alone", () => {
		for (const entry of GUIDE_ROUTE_SUGGESTIONS) for (const id of entry.guides) expect(LIVE_GUIDE_IDS).toContain(id);
		const ids = (pathname: string) => GUIDE_ROUTE_SUGGESTIONS.filter((entry) => entry.match({ pathname })).flatMap((entry) => entry.guides);
		expect(ids("/dashboard")).toContain("add-your-first-listing");
		expect(ids("/dashboard/listings/l1")).toContain("record-an-extension");
		expect(ids("/dashboard/import")).toEqual(["import-a-portfolio-from-csv"]);
		expect(ids("/dashboard/settings/channels")).toEqual(["set-reminder-stages-and-a-channel"]);
		expect(ids("/dashboard/api-docs")).toEqual(["push-from-ci-with-an-api-key"]);
		expect(ids("/dashboard/importer")).toEqual([]);
	});

	it("suggests by the route, at most three, never twice, never a guide already done or absent", () => {
		expect(suggestGuides(facts(), available, [], { pathname: "/dashboard" }, routes)).toEqual(["add-an-item", "set-a-default-channel", "read-an-item"]);
		expect(suggestGuides(facts(), available, [fixtureId("add-an-item")], { pathname: "/dashboard" }, routes)).toEqual(["set-a-default-channel", "read-an-item", "post-an-update"]);
		expect(suggestGuides(facts(), available, [], plans, routes)).toEqual(["change-a-plan", "set-up-billing", "add-an-item"]);
	});

	it("reads the empty portfolio from a known count only", () => {
		expect(stepFactHolds("portfolioEmpty", facts())).toBeUndefined();
		expect(stepFactHolds("portfolioEmpty", facts({ listings: 0 }))).toBe(true);
		expect(stepFactHolds("portfolioEmpty", facts({ listings: 1 }))).toBe(false);
	});
});

describe("guides the account is past", () => {
	const first = "add-your-first-listing" as Parameters<typeof guideIsPast>[0];
	const own = fixtureGuides({ [first]: guide(first), "read-an-item": guide("read-an-item") });
	const here: typeof GUIDE_ROUTE_SUGGESTIONS = [{ match: () => true, guides: [first, fixtureId("read-an-item")] }];

	it("never suggests the first-listing guide once the account has listings", () => {
		expect(suggestGuides(facts({ listings: 3 }), own, [], { pathname: "/dashboard" }, here)).toEqual([fixtureId("read-an-item")]);
		expect(suggestGuides(facts({ listings: 0 }), own, [], { pathname: "/dashboard" }, here)).toEqual([first, fixtureId("read-an-item")]);
	});

	it("never hides a guide on an unknown fact", () => {
		expect(guideIsPast(first, facts())).toBe(false);
		expect(suggestGuides(facts(), own, [], { pathname: "/dashboard" }, here)).toContain(first);
	});
});
