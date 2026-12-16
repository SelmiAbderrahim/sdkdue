import { describe, expect, it, vi } from "vitest";
import { browserTimezone, isValidTimezone, timezoneSchema } from "./timezone";

describe("timezones", () => {
  it.each(["UTC", "Etc/UTC", "Europe/Berlin", "US/Eastern"])("accepts %s without supportedValuesOf", value => {
    expect(isValidTimezone(value)).toBe(true); expect(timezoneSchema.parse(value)).toBe(value);
  });
  it.each(["", "Mars/Base", " Europe/Berlin ", "x".repeat(101)])("rejects invalid zone %s", timezone => {
    expect(timezoneSchema.safeParse(timezone).success).toBe(false);
  });
  it("uses the browser timezone and falls back safely when Intl fails", () => {
    expect(browserTimezone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const spy = vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => { throw new RangeError(); });
    try { expect(browserTimezone()).toBe("UTC"); } finally { spy.mockRestore(); }
  });
});
