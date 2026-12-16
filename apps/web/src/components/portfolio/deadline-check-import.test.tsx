// The deadline check hand-off after the first sign-in: listings created through the portfolio's create mutation,
// the hand-off cleared before any request, one toast. Only the service is faked.
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HANDOFF_KEY, saveHandoff, type HandoffApp } from "@/lib/public-rules/handoff";
import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";

import { DeadlineCheckImport, importApps, skipReason } from "./deadline-check-import";

const { createListing, toast } = vi.hoisted(() => ({
	createListing: vi.fn(),
	toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/services/portfolio/portfolioService", () => ({ PortfolioService: { createListing } }));
vi.mock("@/lib/toast", () => ({ toast }));

const app = (packageName: string, over: Partial<HandoffApp> = {}): HandoffApp => ({ title: packageName, packageName, formFactor: "phone_tablet", targetSdk: 34, ...over });
const conflict = () => Object.assign(new Error("exists"), { data: { code: "CONFLICT" } });
const limit = () => Object.assign(new Error("limit"), { data: { code: "BAD_REQUEST" } });

function mount() {
	const { Wrapper, client } = createWrapper();
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const view = render(<Wrapper><DeadlineCheckImport /></Wrapper>);
	return { ...view, invalidate };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => window.sessionStorage.clear());

describe("DeadlineCheckImport", () => {
	it("does nothing without a hand-off", async () => {
		const { container } = mount();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(container).toBeEmptyDOMElement();
		expect(createListing).not.toHaveBeenCalled();
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("creates each app as a listing with one target, clears the hand-off first and reports counts", async () => {
		saveHandoff([app("com.example.one", { title: "One" }), app("com.example.two", { formFactor: "wear_os", targetSdk: 33 })]);
		let storedDuringRequest: string | null = "unset";
		createListing.mockImplementation(async () => {
			storedDuringRequest = window.sessionStorage.getItem(HANDOFF_KEY);
			return { listingId: "l" };
		});
		const { container, invalidate } = mount();
		await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
		expect(container).toBeEmptyDOMElement();
		expect(storedDuringRequest).toBeNull();
		expect(createListing.mock.calls.map(([input]) => input)).toEqual([
			{ title: "One", packageName: "com.example.one", targets: [{ formFactor: "phone_tablet", targetSdk: 34 }] },
			{ title: "com.example.two", packageName: "com.example.two", targets: [{ formFactor: "wear_os", targetSdk: 33 }] },
		]);
		expect(toast.success).toHaveBeenCalledWith("deadlineCheckImport.created");
		expect(invalidate).toHaveBeenCalledWith({ queryKey: ["portfolio", "listings"] });
	});

	it("names how many were skipped and why in one toast", async () => {
		saveHandoff([app("com.example.one"), app("com.example.two"), app("com.example.three")]);
		createListing.mockResolvedValueOnce({ listingId: "l1" }).mockRejectedValueOnce(conflict()).mockRejectedValueOnce(limit());
		mount();
		await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
		// The title has no full stop; what was skipped is the description.
		const [title, options] = toast.warning.mock.calls[0]! as [string, { description?: string }];
		expect(title).toContain("deadlineCheckImport.created");
		expect(options.description).toContain("deadlineCheckImport.skipped");
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("says nothing was added when every app was refused", async () => {
		saveHandoff([app("com.example.one")]);
		createListing.mockRejectedValueOnce(conflict());
		mount();
		await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
		expect(toast.error.mock.calls[0]![0]).toContain("deadlineCheckImport.noneCreated");
	});

	it("never imports twice, even when mounted again", async () => {
		saveHandoff([app("com.example.one")]);
		createListing.mockResolvedValue({ listingId: "l1" });
		const first = mount();
		await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
		first.unmount();
		mount();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(createListing).toHaveBeenCalledTimes(1);
	});

	it("ignores a malformed hand-off and removes it", async () => {
		window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ v: 1, savedAt: new Date().toISOString(), apps: [{ packageName: "nope" }] }));
		mount();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(createListing).not.toHaveBeenCalled();
		expect(window.sessionStorage.getItem(HANDOFF_KEY)).toBeNull();
	});
});

describe("importApps", () => {
	it("stops asking once the plan's limit is reached", async () => {
		const create = vi.fn().mockRejectedValueOnce(limit());
		const outcome = await importApps([app("a.b"), app("c.d"), app("e.f")], create);
		expect(create).toHaveBeenCalledTimes(1);
		expect(outcome).toEqual({ created: 0, skipped: { duplicate: 0, limit: 3, failed: 0 } });
	});

	it("classifies refusals", () => {
		expect(skipReason(conflict())).toBe("duplicate");
		expect(skipReason(limit())).toBe("limit");
		expect(skipReason({ data: { code: "BAD_REQUEST", validationErrors: {} } })).toBe("failed");
		expect(skipReason({ data: { code: "INTERNAL_SERVER_ERROR" } })).toBe("failed");
		expect(skipReason(new TypeError("Failed to fetch"))).toBe("failed");
	});
});
