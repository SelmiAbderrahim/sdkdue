import { describe, expect, it } from "vitest";
import { safeAuthReturn } from "./auth-return";
describe("session return destinations", () => {
  it("preserves dashboard tabs and filters", () => {
    for (const path of ["/dashboard?group=tag&search=api", "/dashboard/listings/l1?tab=history", "/dashboard/api-keys#draft"]) expect(safeAuthReturn(path)).toBe(path);
  });
  it.each(["https://evil.invalid", "//evil.invalid", "/\\evil.invalid", "/dashboard/../../login", "/dashboardevil", "/login", "/superadmin/users", "javascript:alert(1)", " /dashboard", "/dashboard\n", null, 123])("rejects external or unrelated destinations: %s", value => {
    expect(safeAuthReturn(value)).toBeUndefined();
  });
});

describe("the guide deep link through sign-in", () => {
  it("keeps /dashboard?guide=<id> as the return address, so the guide starts after login", () => {
    expect(safeAuthReturn("/dashboard?guide=add-a-channel")).toBe("/dashboard?guide=add-a-channel");
  });

  it("never turns a guide link into another destination", () => {
    for (const value of ["/guide/add-a-channel", "/guide?next=/dashboard", "//evil.example/dashboard?guide=x", "https://evil.example/dashboard?guide=x", "/dashboard/../guide/x"]) {
      const kept = safeAuthReturn(value);
      if (kept !== undefined) expect(kept.startsWith("/dashboard"), value).toBe(true);
      else expect(kept).toBeUndefined();
    }
    expect(safeAuthReturn("/guide/add-a-channel")).toBeUndefined();
  });
});
