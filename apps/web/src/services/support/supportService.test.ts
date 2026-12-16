import { beforeEach, describe, expect, it, vi } from "vitest";

import { trpcMutation, trpcQuery } from "@/lib/api/trpc";

import { SupportService } from "./supportService";

vi.mock("@/lib/api/trpc", () => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
}));

const mockQuery = vi.mocked(trpcQuery);
const mockMutation = vi.mocked(trpcMutation);

beforeEach(() => {
	vi.clearAllMocks();
	mockQuery.mockResolvedValue(undefined as never);
	mockMutation.mockResolvedValue(undefined as never);
});

describe("SupportService", () => {
	it("getInfo queries support.info", async () => {
		await SupportService.getInfo();
		expect(mockQuery).toHaveBeenCalledWith("support", "info");
	});

	it("submit mutates support.submit with the input", async () => {
		await SupportService.submit({ category: "account", message: "help" });
		expect(mockMutation).toHaveBeenCalledWith("support", "submit", {
			category: "account",
			message: "help",
		});
	});
});
