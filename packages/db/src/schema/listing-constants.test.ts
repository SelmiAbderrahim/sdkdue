import { describe, expect, it } from "vitest";
import { DEADLINE_STATUSES, DEFAULT_REMINDER_STAGES, LISTING_STATUS_ORDER, REMINDER_DAY_OF_STAGE, stagesWithDayOf, URGENCY_ORDER } from "./listing-constants";

describe("stagesWithDayOf (one source for the fixed day-of stage)", () => {
	it("adds the day-of stage once, keeps the plan's stages unique, most days first", () => {
		expect(stagesWithDayOf([7, 30, 7])).toEqual([30, 7, REMINDER_DAY_OF_STAGE]);
		expect(stagesWithDayOf([])).toEqual([REMINDER_DAY_OF_STAGE]);
		expect(stagesWithDayOf(DEFAULT_REMINDER_STAGES).at(-1)).toBe(0);
	});
});

describe("LISTING_STATUS_ORDER", () => {
	it("holds every status once and puts a real deadline before unverified", () => {
		expect([...LISTING_STATUS_ORDER].sort()).toEqual([...DEADLINE_STATUSES].sort());
		const at = (status: (typeof LISTING_STATUS_ORDER)[number]) => LISTING_STATUS_ORDER.indexOf(status);
		for (const status of ["overdue", "extended", "update_blocked"] as const) expect(at(status)).toBeLessThan(at("unverified"));
	});
});

describe("URGENCY_ORDER", () => {
	it("is the listing order with a confirmed exemption last, every status once", () => {
		expect(URGENCY_ORDER).toEqual([...LISTING_STATUS_ORDER.filter((status) => status !== "exempt"), "exempt"]);
		expect([...URGENCY_ORDER].sort()).toEqual([...DEADLINE_STATUSES].sort());
		expect(LISTING_STATUS_ORDER[0]).toBe("exempt");
	});
});
