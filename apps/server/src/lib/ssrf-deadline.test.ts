import { beforeEach, describe, expect, it, vi } from "vitest";
import { isTransientSendError } from "./retry";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", async importOriginal => ({ ...(await importOriginal<typeof import("node:dns/promises")>()), lookup }));

// The resolver's in-progress table is module state, and these lookups never finish.
const freshSsrf = async () => { vi.resetModules(); return import("./ssrf"); };
const stalled = () => new Promise<never>(() => undefined);

beforeEach(() => { lookup.mockReset(); });

describe("a stalled resolver", () => {
  it("cannot outlive the request's deadline, and is reported as a DNS problem", async () => {
    lookup.mockImplementation(stalled);
    const { safeFetch } = await freshSsrf();
    const error = await safeFetch("https://stalled.example.com/", { signal: AbortSignal.timeout(20) }).catch(reason => reason);
    expect(error.code).toBe("ETIMEOUT");
  });

  it("rejects at once when the deadline has already passed", async () => {
    lookup.mockImplementation(stalled);
    const { safeFetch } = await freshSsrf();
    await expect(safeFetch("https://stalled.example.com/", { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "ETIMEOUT" });
  });

  it("shares one in-progress lookup per name, and validates the answer for each caller", async () => {
    let finish: (answers: Array<{ address: string; family: number }>) => void = () => undefined;
    lookup.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { resolveAndPin } = await freshSsrf();
    const both = Promise.all([resolveAndPin("shared.example.com"), resolveAndPin("shared.example.com")]);
    await vi.waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
    finish([{ address: "93.184.216.34", family: 4 }]);
    expect((await both).map(answer => answer.address)).toEqual(["93.184.216.34", "93.184.216.34"]);
  });

  it("still blocks a private answer through the shared lookup", async () => {
    lookup.mockResolvedValue([{ address: "10.0.0.1", family: 4 }]);
    const { resolveAndPin } = await freshSsrf();
    await expect(resolveAndPin("rebind.example.com")).rejects.toThrow(/private/i);
  });

  it("looks a name up again once the previous lookup finished", async () => {
    lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const { resolveAndPin } = await freshSsrf();
    await resolveAndPin("again.example.com");
    await resolveAndPin("again.example.com");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("stops sharing a lookup that never returns", async () => {
    lookup.mockImplementation(stalled);
    const { resolveAndPin } = await freshSsrf();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      void resolveAndPin("hung.example.com").catch(() => undefined);
      await vi.waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
      void resolveAndPin("hung.example.com").catch(() => undefined);
      await Promise.resolve();
      expect(lookup).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(30_000);
      void resolveAndPin("hung.example.com").catch(() => undefined);
      await vi.waitFor(() => expect(lookup).toHaveBeenCalledTimes(2));
    } finally { vi.useRealTimers(); }
  });

  it("bounds the backlog instead of queueing without limit", async () => {
    lookup.mockImplementation(stalled);
    const { resolveAndPin } = await freshSsrf();
    for (let index = 0; index < 64; index++) void resolveAndPin(`host${index}.example.com`).catch(() => undefined);
    await vi.waitFor(() => expect(lookup).toHaveBeenCalledTimes(64));
    await expect(resolveAndPin("one-too-many.example.com")).rejects.toMatchObject({ code: "ETIMEOUT" });
    expect(lookup).toHaveBeenCalledTimes(64);
  });
});

describe("internal host detection", () => {
  it.each(["10.0.0.5", "127.0.0.1", "[::1]", "db", "app.internal", "printer.local", "10-0-0-1.sslip.io"])("treats %s as internal", async host => {
    expect((await freshSsrf()).isInternalHost(host)).toBe(true);
  });
  it.each(["example.com", "1.1.1.1", "api.example.com."])("treats %s as public", async host => {
    expect((await freshSsrf()).isInternalHost(host)).toBe(false);
  });
});

describe("notification retries for wrapped DNS failures", () => {
  it("retries a resolver failure the egress guard wrapped", async () => {
    const { SsrfBlockedError } = await import("./ssrf");
    for (const code of ["EAI_AGAIN", "ETIMEOUT"]) {
      expect(isTransientSendError(Object.assign(new SsrfBlockedError("DNS resolution failed"), { cause: Object.assign(new Error("dns"), { code }) }))).toBe(true);
    }
  });
  it("does not retry a real policy block or a missing name", async () => {
    const { SsrfBlockedError } = await import("./ssrf");
    expect(isTransientSendError(new SsrfBlockedError("Blocked private/internal address"))).toBe(false);
    expect(isTransientSendError(Object.assign(new SsrfBlockedError("DNS resolution failed"), { cause: Object.assign(new Error("dns"), { code: "ENOTFOUND" }) }))).toBe(false);
  });
});
