import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORM_FACTORS } from "@sdkdue/db/listing-constants";
import { PUBLIC_PATHS } from "@sdkdue/db/public-paths";

import snapshot from "./snapshot.json";
import {
	FORM_FACTOR_SLUGS,
	SNAPSHOT_RULES,
	currentRule,
	fetchPublicRules,
	formFactorFromSlug,
	localToday,
	parsePublicRule,
	parsePublicRules,
	provisionalRule,
	rulesCheckedOn,
	upcomingRule,
	usePublicRules,
	type PublicRule,
} from "./index";

const rule = (overrides: Partial<PublicRule> = {}): PublicRule => ({
	cycle: "2030",
	formFactor: "wear_os",
	newUpdateMinApi: 61,
	existingMinApi: 60,
	effectiveDate: "2030-08-31",
	extensionUntil: "2030-11-01",
	state: "published",
	sourceUrl: "https://example.test/rules",
	checkedAt: "2030-01-02",
	note: null,
	...overrides,
});

afterEach(() => vi.unstubAllGlobals());

describe("the build-time snapshot", () => {
	it("is what policy.public.rules returned: valid rules only, every one parsed", () => {
		expect(SNAPSHOT_RULES.length).toBe((snapshot as { rules: unknown[] }).rules.length);
		for (const item of SNAPSHOT_RULES) expect(item.state === "published" || item.state === "provisional").toBe(true);
	});

	it("carries no field the public procedure does not send", () => {
		const allowed = ["cycle", "formFactor", "newUpdateMinApi", "existingMinApi", "effectiveDate", "extensionUntil", "state", "sourceUrl", "checkedAt", "note"];
		for (const item of (snapshot as { rules: Record<string, unknown>[] }).rules) expect(Object.keys(item).sort()).toEqual([...allowed].sort());
	});
});

describe("parsing", () => {
	it("accepts the server's shape and refuses anything else", () => {
		expect(parsePublicRule(rule())).toEqual(rule());
		for (const bad of [null, "x", { ...rule(), formFactor: "watch" }, { ...rule(), state: "retired" }, { ...rule(), newUpdateMinApi: 350 }, { ...rule(), effectiveDate: "31/08/2030" }, { ...rule(), sourceUrl: "http://example.test" }, { ...rule(), cycle: "next" }]) {
			expect(parsePublicRule(bad)).toBeNull();
		}
		expect(parsePublicRules([rule(), { ...rule(), state: "retired" }])).toBeNull();
		expect(parsePublicRules("x")).toBeNull();
		expect(parsePublicRules([])).toEqual([]);
	});
});

describe("selection", () => {
	const older = rule({ cycle: "2029", effectiveDate: "2029-08-31", newUpdateMinApi: 59, existingMinApi: 58, checkedAt: "2029-12-01" });
	const newer = rule();
	const provisional = rule({ cycle: "2031", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, extensionUntil: null });

	it("the rule in force is the latest that has started; before any, the next one", () => {
		expect(currentRule([older, newer], "wear_os", "2030-09-01")).toBe(newer);
		expect(currentRule([older, newer], "wear_os", "2030-01-01")).toBe(older);
		expect(currentRule([newer], "wear_os", "2030-01-01")).toBe(newer);
		expect(currentRule([newer], "xr", "2030-09-01")).toBeNull();
		expect(currentRule([provisional], "wear_os", "2030-09-01")).toBeNull();
	});

	it("an upcoming rule is a published one still ahead; a provisional rule is only a heads-up", () => {
		expect(upcomingRule([older, newer], "wear_os", "2030-01-01")).toBe(newer);
		expect(upcomingRule([older, newer], "wear_os", "2030-09-01")).toBeNull();
		expect(provisionalRule([older, provisional], "wear_os")).toBe(provisional);
		expect(provisionalRule([older], "wear_os")).toBeNull();
	});

	it("the rules-checked date is the earliest checkedAt", () => {
		expect(rulesCheckedOn([older, newer])).toBe(older.checkedAt);
		expect(rulesCheckedOn([newer, older])).toBe(older.checkedAt);
		expect(rulesCheckedOn([])).toBeNull();
	});

	it("maps every form factor to its page and back", () => {
		for (const formFactor of FORM_FACTORS) {
			expect(formFactorFromSlug(FORM_FACTOR_SLUGS[formFactor])).toBe(formFactor);
			expect(PUBLIC_PATHS).toContain(`/requirements/${FORM_FACTOR_SLUGS[formFactor]}`);
		}
		expect(formFactorFromSlug("wear_os")).toBeNull();
		expect(formFactorFromSlug("phone")).toBeNull();
	});

	it("today is the visitor's own calendar date", () => {
		expect(localToday(new Date(2030, 0, 5, 23, 59))).toBe("2030-01-05");
	});
});

describe("the live refresh", () => {
	const answer = (body: unknown, ok = true) => vi.fn().mockResolvedValue({ ok, json: async () => body });

	it("reads the public procedure without credentials", async () => {
		const fetchMock = answer({ result: { data: { json: [rule()] } } });
		vi.stubGlobal("fetch", fetchMock);
		expect(await fetchPublicRules()).toEqual([rule()]);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toMatch(/\/api\/trpc\/policy\.public\.rules$/);
		expect(init.credentials).toBe("omit");
	});

	it("keeps the snapshot on a failed or malformed answer", async () => {
		vi.stubGlobal("fetch", answer({}, false));
		expect(await fetchPublicRules()).toBeNull();
		vi.stubGlobal("fetch", answer({ result: { data: { json: [{ nope: true }] } } }));
		expect(await fetchPublicRules()).toBeNull();
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
		expect(await fetchPublicRules()).toBeNull();
	});

	it("starts from the snapshot and switches to the server's answer, an empty table included", async () => {
		vi.stubGlobal("fetch", answer({ result: { data: { json: [] } } }));
		const { result } = renderHook(() => usePublicRules());
		expect(result.current.source).toBe("snapshot");
		expect(result.current.rules).toBe(SNAPSHOT_RULES);
		await waitFor(() => expect(result.current.source).toBe("live"));
		expect(result.current.rules).toEqual([]);
		expect(result.current.checkedOn).toBeNull();
	});

	it("stays on the snapshot when the server cannot be reached", async () => {
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
		const { result } = renderHook(() => usePublicRules());
		await act(async () => { await Promise.resolve(); });
		expect(result.current.source).toBe("snapshot");
	});
});
