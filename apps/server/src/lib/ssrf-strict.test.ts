import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAllowedAddress, assertAllowedHostname, assertAllowedUrl, assertOutboundUrlAllowed, resolveAndPin, safeFetch, SsrfBlockedError, validatingLookup } from "./ssrf";

afterEach(() => { vi.restoreAllMocks(); });

describe("egress always refuses private destinations", () => {
  it("refuses private and internal destinations by name and literal", async () => {
    for (const url of ["http://10.0.0.1/", "http://127.0.0.1:8080/", "http://[::1]/", "http://localhost/", "http://fixture:8080/up", "http://db.internal/", "http://10-0-0-1.sslip.io/", "http://169.254.169.254/"]) {
      expect(() => assertAllowedUrl(url), url).toThrow(SsrfBlockedError);
    }
    expect(() => assertAllowedHostname("printer.local")).toThrow(SsrfBlockedError);
    expect(() => assertAllowedAddress("192.168.1.10")).toThrow(SsrfBlockedError);
    await expect(resolveAndPin("public.example", async () => [{ address: "192.168.1.10", family: 4 }])).rejects.toThrow(SsrfBlockedError);
    await expect(resolveAndPin("public.example", async () => [{ address: "93.184.216.34", family: 4 }])).resolves.toMatchObject({ address: "93.184.216.34" });
  });

  it("fails closed on DNS failure", async () => {
    const failing = async () => { throw Object.assign(new Error("nx"), { code: "ENOTFOUND" }); };
    await expect(assertOutboundUrlAllowed("https://nowhere.example/", failing)).rejects.toThrow(SsrfBlockedError);
  });

  it("never connects a request to a blocked destination", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(safeFetch("http://127.0.0.1:9/", {})).rejects.toThrow(SsrfBlockedError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses private answers in the socket lookup", async () => {
    const error = await new Promise<unknown>(resolve => validatingLookup("localhost", { all: true }, (lookupError) => resolve(lookupError)));
    expect(error).toBeInstanceOf(SsrfBlockedError);
  });
});
