import { describe, expect, it } from "vitest";
import { countryName, readHostingProvider, readOperator, readSourceRepositoryUrl, readSupportEmail } from "./operator";

const FULL = {
	VITE_OPERATOR_NAME: " Example Ltd ",
	VITE_OPERATOR_ADDRESS: "1 Example Street, Exampletown",
	VITE_OPERATOR_COUNTRY: "FR",
	VITE_SUPPORT_EMAIL: "help@example.org",
	VITE_HOSTING_PROVIDER: "Example Hosting",
	VITE_HOSTING_COUNTRY: "DE",
};

describe("operator settings", () => {
	it("reads every value, trimmed", () => {
		expect(readOperator(FULL)).toEqual({ name: "Example Ltd", address: "1 Example Street, Exampletown", country: "FR" });
		expect(readSupportEmail(FULL)).toBe("help@example.org");
		expect(readHostingProvider(FULL)).toEqual({ name: "Example Hosting", country: "DE" });
		expect(readHostingProvider({ VITE_HOSTING_PROVIDER: "Example Hosting" })).toEqual({ name: "Example Hosting", country: "" });
	});

	it("has no default: nothing set names nobody", () => {
		for (const env of [{}, Object.fromEntries(Object.keys(FULL).map((key) => [key, " "]))]) {
			expect(readOperator(env)).toBeNull();
			expect(readSupportEmail(env)).toBeNull();
			expect(readHostingProvider(env)).toBeNull();
			expect(readSourceRepositoryUrl(env)).toBeNull();
		}
	});

	it.each(["VITE_OPERATOR_NAME", "VITE_OPERATOR_ADDRESS", "VITE_OPERATOR_COUNTRY", "VITE_SUPPORT_EMAIL"])("treats the operator as not named without %s", (key) => {
		expect(readOperator({ ...FULL, [key]: "" })).toBeNull();
	});
});

describe("readSourceRepositoryUrl", () => {
	it("accepts web addresses only", () => {
		expect(readSourceRepositoryUrl({ VITE_SOURCE_REPOSITORY_URL: "https://git.example.org/team/app" })).toBe("https://git.example.org/team/app");
		for (const value of ["javascript:alert(1)", "git@example.org:team/app.git", "example.org/app", "https://a b"]) {
			expect(readSourceRepositoryUrl({ VITE_SOURCE_REPOSITORY_URL: value }), value).toBeNull();
		}
	});
});

describe("countryName", () => {
	it("translates a country code and keeps a name as written", () => {
		expect(["en", "fr", "de", "es", "ar"].map((language) => countryName("de", language))).toEqual(["Germany", "Allemagne", "Deutschland", "Alemania", "ألمانيا"]);
		expect(countryName("Scotland", "fr")).toBe("Scotland");
	});
});
