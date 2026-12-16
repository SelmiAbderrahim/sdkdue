import { describe, expect, it } from "vitest";
import { envInt } from "./env-int";

describe("envInt", () => {
	it("falls back for unset, blank, malformed and out-of-range values", () => {
		for (const raw of [undefined, "", "  ", "abc", "1.5", "20x", "9007199254740993"]) expect(envInt(raw, 20)).toBe(20);
		expect(envInt("0", 20, { min: 1 })).toBe(20);
		expect(envInt("5000", 20, { max: 1000 })).toBe(20);
	});
	it("accepts integers inside the bounds", () => {
		expect(envInt(" 32 ", 20, { min: 1, max: 1000 })).toBe(32);
		expect(envInt("0", 20)).toBe(0);
		expect(envInt("-3", 20)).toBe(-3);
	});
});
