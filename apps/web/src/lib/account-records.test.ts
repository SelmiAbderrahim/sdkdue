// Per-device records of the signed-in app: closed values only, malformed values ignored, all cleared on sign-out.
import { afterEach, expect, it } from "vitest";
import { clearAccountRecords, dismissVerifyBanner, readPortfolioShape, verifyBannerDismissed, writePortfolioShape } from "./account-records";

afterEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });

it("keeps the banner's choice for the browser session only", () => {
	expect(verifyBannerDismissed()).toBe(false);
	dismissVerifyBanner();
	expect(window.sessionStorage.getItem("sdkdue:verify-email-banner")).toBe("dismissed");
	expect(window.localStorage.length).toBe(0);
	expect(verifyBannerDismissed()).toBe(true);
});

it("remembers the portfolio's shape per account as a closed value and ignores anything else", () => {
	expect(readPortfolioShape("u1")).toBeNull();
	writePortfolioShape("u1", "empty");
	expect(readPortfolioShape("u1")).toBe("empty");
	expect(readPortfolioShape("u2")).toBeNull();
	window.localStorage.setItem("sdkdue:portfolio-shape:u2", "{\"listings\":3}");
	expect(readPortfolioShape("u2")).toBeNull();
	expect(readPortfolioShape(undefined)).toBeNull();
	writePortfolioShape(undefined, "list");
	expect(window.localStorage.length).toBe(2);
});

it("clears every record on sign-out, the guide's included, and leaves other keys", () => {
	writePortfolioShape("u1", "list");
	dismissVerifyBanner();
	window.localStorage.setItem("sdkdue:guide:u1:running", "x");
	window.localStorage.setItem("sdkdue-theme", "dark");
	clearAccountRecords();
	expect(readPortfolioShape("u1")).toBeNull();
	expect(verifyBannerDismissed()).toBe(false);
	expect(window.localStorage.getItem("sdkdue:guide:u1:running")).toBeNull();
	expect(window.localStorage.getItem("sdkdue-theme")).toBe("dark");
});

it("survives refused storage", () => {
	const original = Object.getOwnPropertyDescriptor(window, "localStorage")!;
	Object.defineProperty(window, "localStorage", { configurable: true, get: () => { throw new Error("denied"); } });
	try {
		expect(readPortfolioShape("u1")).toBeNull();
		expect(() => writePortfolioShape("u1", "list")).not.toThrow();
		expect(() => clearAccountRecords()).not.toThrow();
	} finally {
		Object.defineProperty(window, "localStorage", original);
	}
});
