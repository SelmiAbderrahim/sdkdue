import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// auth-config reads env once at module load, so each case stubs env and
// re-imports the module via vi.resetModules() + dynamic import.

beforeEach(() => {
	vi.resetModules();
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("REQUIRE_EMAIL_VERIFICATION", () => {
	it("defaults to true when unset", async () => {
		vi.stubEnv("REQUIRE_EMAIL_VERIFICATION", undefined);
		const mod = await import("./auth-config");
		expect(mod.REQUIRE_EMAIL_VERIFICATION).toBe(true);
	});

	it("is false only for the literal 'false' (case-insensitive)", async () => {
		vi.stubEnv("REQUIRE_EMAIL_VERIFICATION", "FALSE");
		const mod = await import("./auth-config");
		expect(mod.REQUIRE_EMAIL_VERIFICATION).toBe(false);
	});

	it("is true for any other value", async () => {
		vi.stubEnv("REQUIRE_EMAIL_VERIFICATION", "yes");
		const mod = await import("./auth-config");
		expect(mod.REQUIRE_EMAIL_VERIFICATION).toBe(true);
	});
});

describe("PUBLIC_WEB_URL", () => {
	it("defaults to the local web port when it is unset or empty", async () => {
		vi.stubEnv("PUBLIC_WEB_URL", "");
		const mod = await import("./auth-config");
		expect(mod.PUBLIC_WEB_URL).toBe("http://localhost:3620");
	});

	it("uses the env override when set", async () => {
		vi.stubEnv("PUBLIC_WEB_URL", "https://status.example.com");
		const mod = await import("./auth-config");
		expect(mod.PUBLIC_WEB_URL).toBe("https://status.example.com");
	});
});

describe("requireAuthSecret", () => {
	it("refuses a missing or blank secret and returns a set one", async () => {
		const { requireAuthSecret } = await import("./auth-config");
		for (const value of [undefined, "", "   "]) expect(() => requireAuthSecret(value)).toThrow(/BETTER_AUTH_SECRET/);
		expect(requireAuthSecret("a-real-secret")).toBe("a-real-secret");
	});
});

describe("isLocalAddress", () => {
	it.each(["http://localhost:3620", "http://127.0.0.1:3620", "http://[::1]:3620", "https://sdkdue.localhost"])("%s is local", async (url) => {
		const { isLocalAddress } = await import("./auth-config");
		expect(isLocalAddress(url)).toBe(true);
	});

	it.each(["https://sdkdue.example.org", "http://localhost.example.org", "http://127.0.0.1.example.org", "http://192.168.1.10:3620", "http://web", "not a url", ""])("%j is not local", async (url) => {
		const { isLocalAddress } = await import("./auth-config");
		expect(isLocalAddress(url)).toBe(false);
	});
});
