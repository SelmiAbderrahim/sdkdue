import { afterEach, describe, expect, it, vi } from "vitest";
import {
	assertOutboundUrlAllowed,
	isBlockedIp,
	safeFetch,
	SsrfBlockedError,
} from "./ssrf";

// ---------------------------------------------------------------------------
// Egress-filtering / SSRF guard. IP classification and redirect re-validation
// are pure; DNS-backed paths use IP literals (no lookup) or `localhost` /
// `*.invalid` (deterministic offline) so no real network is required.
// ---------------------------------------------------------------------------

afterEach(() => { vi.restoreAllMocks(); });

describe("isBlockedIp — IPv4", () => {
	it.each([
		["8.8.8.8", false],
		["1.1.1.1", false],
		["11.0.0.1", false],
		["172.15.0.1", false],
		["172.32.0.1", false],
		["192.0.2.1", false],
		["100.63.0.1", false],
		["100.128.0.1", false],
		["198.20.0.1", false],
		["0.0.0.0", true],
		["10.1.2.3", true],
		["127.0.0.1", true],
		["169.254.169.254", true],
		["172.16.0.1", true],
		["172.31.255.255", true],
		["192.168.1.1", true],
		["192.0.0.1", true],
		["100.64.0.1", true],
		["198.18.0.1", true],
		["198.19.255.255", true],
		["224.0.0.1", true],
		["240.0.0.1", true],
		["255.255.255.255", true],
	])("%s -> blocked=%s", (ip, blocked) => {
		expect(isBlockedIp(ip)).toBe(blocked);
	});
});

describe("isBlockedIp — IPv6", () => {
	it.each([
		["::1", true],
		["::", true],
		["fe80::1", true],
		["fc00::1", true],
		["fd12:3456::1", true],
		["::ffff:127.0.0.1", true],
		["::ffff:8.8.8.8", false],
		["2606:4700:4700::1111", false],
		["2001:4860:4860::8888", false],
		["2001:4860:4860:0:0:0:0:8888", false],
		["fe80::1%eth0", true],
		["fe00::1", false],
		// Embedded-IPv4 and special-purpose forms that must not bypass the IPv4 rules.
		["::7f00:1", true],
		["::a9fe:a9fe", true],
		["64:ff9b::a9fe:a9fe", true],
		["64:ff9b::808:808", false],
		["64:ff9b:1::1", true],
		["2002:7f00:1::", true],
		["2002:0808:0808::1", false],
		["2001:0:4136:e378:8000:63bf:3fff:fdd2", true],
		["ff02::1", true],
	])("%s -> blocked=%s", (ip, blocked) => {
		expect(isBlockedIp(ip)).toBe(blocked);
	});
});

describe("isBlockedIp — malformed input is fail-closed", () => {
	it.each([
		"not-an-ip",
		"1.2.3",
		"1.2.3.256",
		"1.2.3.4.5",
		"1::2::3",
		"gg::",
		"12345::",
		":::",
		"1:2:3:4:5:6:7:8:9",
		"1:2:3:4:5:6:7:8::9",
		"::1.2.3.4:5",
		"::1.2.3.999",
	])("%s is blocked", (value) => {
		expect(isBlockedIp(value)).toBe(true);
	});

	it("treats a public IPv4-mapped address as allowed", () => {
		expect(isBlockedIp("::ffff:1.1.1.1")).toBe(false);
	});
});

describe("assertOutboundUrlAllowed", () => {
	it("rejects an unparseable URL", async () => {
		await expect(assertOutboundUrlAllowed("not a url")).rejects.toBeInstanceOf(
			SsrfBlockedError,
		);
	});

	it("rejects a non-http(s) scheme", async () => {
		await expect(
			assertOutboundUrlAllowed("file:///etc/passwd"),
		).rejects.toThrow(/scheme/i);
	});

	it.each(["http://0.0.0.0/", "http://[::]/"])(
		"rejects unsafe literal %s",
		async (url) => {
			await expect(assertOutboundUrlAllowed(url)).rejects.toBeInstanceOf(SsrfBlockedError);
		},
	);

	it("rejects an IP literal in a blocked range", async () => {
		await expect(assertOutboundUrlAllowed("http://127.0.0.1/")).rejects.toThrow(
			/private\/internal/i,
		);
	});

	it("rejects a bracketed IPv6 loopback literal", async () => {
		await expect(assertOutboundUrlAllowed("http://[::1]/")).rejects.toThrow(
			/private\/internal/i,
		);
	});

	it("allows a public IP literal", async () => {
		await expect(
			assertOutboundUrlAllowed("http://8.8.8.8/path"),
		).resolves.toBeUndefined();
	});

	it("rejects a hostname that resolves to loopback", async () => {
		await expect(assertOutboundUrlAllowed("http://localhost/")).rejects.toThrow(
			/private\/internal/i,
		);
	});

	it("rejects when DNS resolution fails", async () => {
		await expect(
			assertOutboundUrlAllowed("http://does-not-exist.invalid/"),
		).rejects.toThrow(/DNS resolution failed/i);
	});
});

describe("safeFetch", () => {
	function stubFetch(
		responder: (url: string, init?: RequestInit) => Response,
	): { calls: Array<{ url: string; init?: RequestInit }> } {
		const calls: Array<{ url: string; init?: RequestInit }> = [];
		vi.spyOn(globalThis, "fetch").mockImplementation(
			async (input: unknown, init?: RequestInit) => {
				const url = String(input);
				calls.push({ url, init });
				return responder(url, init);
			},
		);
		return { calls };
	}

	it("returns the response and forces manual redirects", async () => {
		const { calls } = stubFetch(() => new Response("ok", { status: 200 }));
		const res = await safeFetch("http://8.8.8.8/");
		expect(res.status).toBe(200);
		expect(calls[0]?.init?.redirect).toBe("manual");
	});

	it("returns a non-redirect error status without following", async () => {
		stubFetch(() => new Response("nope", { status: 404 }));
		const res = await safeFetch("http://8.8.8.8/");
		expect(res.status).toBe(404);
	});

	it("returns a redirect with no Location header as-is", async () => {
		stubFetch(() => new Response(null, { status: 302 }));
		const res = await safeFetch("http://8.8.8.8/");
		expect(res.status).toBe(302);
	});

	it("follows a redirect to another public host", async () => {
		const { calls } = stubFetch((url) =>
			url.endsWith("/start")
				? new Response(null, { status: 302, headers: { location: "/next" } })
				: new Response("ok", { status: 200 }),
		);
		const res = await safeFetch("http://8.8.8.8/start");
		expect(res.status).toBe(200);
		expect(calls).toHaveLength(2);
		expect(calls[1]?.url).toBe("http://8.8.8.8/next");
	});

	it("blocks a redirect that points at an internal address", async () => {
		stubFetch(() =>
			new Response(null, {
				status: 301,
				headers: { location: "http://169.254.169.254/latest/meta-data/" },
			}),
		);
		await expect(safeFetch("http://8.8.8.8/")).rejects.toBeInstanceOf(
			SsrfBlockedError,
		);
	});

	it("rejects after too many redirects", async () => {
		stubFetch(() =>
			new Response(null, {
				status: 302,
				headers: { location: "http://8.8.8.8/loop" },
			}),
		);
		await expect(safeFetch("http://8.8.8.8/loop")).rejects.toThrow(
			/too many redirects/i,
		);
	});

	it("does not echo the resolved address in the error message", async () => {
		const err = await assertOutboundUrlAllowed("http://localhost/").catch((e) => e);
		expect(err).toBeInstanceOf(SsrfBlockedError);
		expect((err as Error).message).not.toMatch(/127\.0\.0\.1|::1/);
	});

	it("drops credential headers and the body on a cross-origin POST redirect", async () => {
		const { calls } = stubFetch((url) =>
			url.startsWith("http://8.8.8.8")
				? new Response(null, { status: 302, headers: { location: "http://1.1.1.1/hook" } })
				: new Response("ok", { status: 200 }),
		);
		await safeFetch("http://8.8.8.8/hook", {
			method: "POST",
			body: "{}",
			headers: { authorization: "Bearer s", "x-api-key": "k", "content-type": "application/json" },
		});
		expect(calls[0]?.init?.body).toBe("{}");
		expect(calls[1]?.init?.method).toBe("GET");
		expect(calls[1]?.init?.body).toBeUndefined();
		const headers = new Headers(calls[1]?.init?.headers);
		expect(headers.get("authorization")).toBeNull();
		expect(headers.get("x-api-key")).toBeNull();
		expect(headers.get("content-type")).toBe("application/json");
	});

	it("keeps custom headers and body on a same-origin 307 redirect", async () => {
		const { calls } = stubFetch((url) =>
			url.endsWith("/a")
				? new Response(null, { status: 307, headers: { location: "/b" } })
				: new Response("ok", { status: 200 }),
		);
		await safeFetch("http://8.8.8.8/a", { method: "POST", body: "x", headers: { "x-api-key": "k" } });
		expect(new Headers(calls[1]?.init?.headers).get("x-api-key")).toBe("k");
		expect(calls[1]?.init?.body).toBe("x");
	});
});
