import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";
import { REQUIRE_EMAIL_VERIFICATION } from "../../../lib/auth-config";

useCleanDatabase();
afterEach(() => void vi.unstubAllEnvs());
describe("account configuration", () => {
  it("returns server policy and defaults to the browser timezone", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "SDKDue <ops@sdkdue.test>");
    const user = await createTestUser();
    expect(await authedCaller(user).config.get()).toEqual({ requireEmailVerification: REQUIRE_EMAIL_VERIFICATION, timezone: null });
  });
  it("never asks for a confirmation that this site cannot mail", async () => {
    const user = await createTestUser();
    for (const [key, from] of [["", "SDKDue <ops@sdkdue.test>"], ["re_test", ""]] as const) {
      vi.stubEnv("RESEND_API_KEY", key);
      vi.stubEnv("EMAIL_FROM", from);
      expect((await authedCaller(user).config.get()).requireEmailVerification).toBe(false);
    }
  });
  it("persists only the caller's validated IANA timezone and supports resetting it", async () => {
    const owner = await createTestUser(), other = await createTestUser();
    const caller = authedCaller(owner);
    await caller.config.setTimezone({ timezone: "Africa/Tunis" });
    expect((await caller.config.get()).timezone).toBe("Africa/Tunis");
    expect((await authedCaller(other).config.get()).timezone).toBeNull();
    await expect(caller.config.setTimezone({ timezone: "invalid/zone" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await caller.config.get()).timezone).toBe("Africa/Tunis");
    await caller.config.setTimezone({ timezone: null });
    expect((await caller.config.get()).timezone).toBeNull();
  });
  it("requires authentication for reads and writes", async () => {
    await expect(publicCaller().config.get()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(publicCaller().config.setTimezone({ timezone: "UTC" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
