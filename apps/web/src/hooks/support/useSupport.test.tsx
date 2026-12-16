import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SupportService } from "@/services/support/supportService";
import { createWrapper } from "@/test/query-wrapper";

import { supportKeys } from "./queryKeys";
import { useSubmitSupportRequest, useSupportInfo } from "./useSupport";

vi.mock("@/services/support/supportService", () => ({
	SupportService: {
		getInfo: vi.fn(),
		submit: vi.fn(),
	},
}));

const svc = vi.mocked(SupportService);

beforeEach(() => {
	vi.clearAllMocks();
});

describe("supportKeys", () => {
	it("derives the info key from the root", () => {
		expect(supportKeys.info()).toEqual(["support", "info"]);
	});
});

describe("useSupportInfo", () => {
	it("fetches support info", async () => {
		svc.getInfo.mockResolvedValue({ available: true });
		const { Wrapper } = createWrapper();
		const { result } = renderHook(() => useSupportInfo(), { wrapper: Wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(svc.getInfo).toHaveBeenCalledTimes(1);
		expect(result.current.data?.available).toBe(true);
	});

	it("does not fetch when disabled", () => {
		const { Wrapper } = createWrapper();
		renderHook(() => useSupportInfo({ enabled: false }), { wrapper: Wrapper });
		expect(svc.getInfo).not.toHaveBeenCalled();
	});
});

describe("useSubmitSupportRequest", () => {
	it("submits a request via the service", async () => {
		svc.submit.mockResolvedValue({ status: "delivered" });
		const { Wrapper } = createWrapper();
		const { result } = renderHook(() => useSubmitSupportRequest(), {
			wrapper: Wrapper,
		});
		const res = await result.current.mutateAsync({
			category: "technical",
			message: "broken",
		});
		expect(res.status).toBe("delivered");
		expect(svc.submit).toHaveBeenCalledWith({
			category: "technical",
			message: "broken",
		});
	});
});
