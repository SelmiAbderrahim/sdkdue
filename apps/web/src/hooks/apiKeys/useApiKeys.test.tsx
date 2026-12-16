import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiKeyService } from "@/services/apiKeys/apiKeyService";
import { apiKeyKeys } from "./queryKeys";
import { createWrapper } from "@/test/query-wrapper";

import {
	useApiKeys,
	useCreateApiKey,
	useRemoveApiKey,
	useRevokeApiKey,
} from "./useApiKeys";

vi.mock("@/services/apiKeys/apiKeyService", () => ({
	ApiKeyService: {
		listApiKeys: vi.fn(),
		createApiKey: vi.fn(),
		revokeApiKey: vi.fn(),
		removeApiKey: vi.fn(),
	},
}));

const svc = vi.mocked(ApiKeyService);

beforeEach(() => {
	vi.clearAllMocks();
});

describe("useApiKeys", () => {
	it("fetches the key list", async () => {
		svc.listApiKeys.mockResolvedValue([{ apiKeyId: "k1" }] as never);
		const { Wrapper } = createWrapper();
		const { result } = renderHook(() => useApiKeys(), { wrapper: Wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual([{ apiKeyId: "k1" }]);
	});

	it("is disabled when enabled is false", () => {
		const { Wrapper } = createWrapper();
		const { result } = renderHook(() => useApiKeys({ enabled: false }), {
			wrapper: Wrapper,
		});
		expect(result.current.fetchStatus).toBe("idle");
		expect(svc.listApiKeys).not.toHaveBeenCalled();
	});
});

describe("useCreateApiKey", () => {
	it("creates a key and invalidates the list", async () => {
		svc.createApiKey.mockResolvedValue({ plaintext: "sdk_x" } as never);
		const { Wrapper, client } = createWrapper();
		const spy = vi.spyOn(client, "invalidateQueries");
		const { result } = renderHook(() => useCreateApiKey(), {
			wrapper: Wrapper,
		});
		await result.current.mutateAsync({ name: "CI" });
		expect(svc.createApiKey).toHaveBeenCalledWith({ name: "CI" });
		expect(spy).toHaveBeenCalledWith({
			queryKey: apiKeyKeys.lists(),
		});
	});
});

describe("useRevokeApiKey", () => {
	it("revokes a key and invalidates the list", async () => {
		svc.revokeApiKey.mockResolvedValue({ success: true } as never);
		const { Wrapper, client } = createWrapper();
		const spy = vi.spyOn(client, "invalidateQueries");
		const { result } = renderHook(() => useRevokeApiKey(), {
			wrapper: Wrapper,
		});
		await result.current.mutateAsync({ apiKeyId: "k1" });
		expect(svc.revokeApiKey).toHaveBeenCalledWith("k1");
		expect(spy).toHaveBeenCalledWith({
			queryKey: apiKeyKeys.lists(),
		});
	});
});

describe("optimistic API key mutations", () => {
	const keys = () => [{ apiKeyId: "k1", revokedAt: null }, { apiKeyId: "k2", revokedAt: null }] as never;
	const read = (client: ReturnType<typeof createWrapper>["client"]) => client.getQueryData<{ apiKeyId: string; revokedAt: string | null }[]>(apiKeyKeys.lists());

	it("marks a key revoked at once and rolls back when revocation fails", async () => {
		svc.revokeApiKey.mockRejectedValue(new Error("503"));
		const { Wrapper, client } = createWrapper();
		client.setQueryData(apiKeyKeys.lists(), keys());
		const { result } = renderHook(() => useRevokeApiKey(), { wrapper: Wrapper });
		await expect(result.current.mutateAsync({ apiKeyId: "k1" })).rejects.toThrow("503");
		expect(read(client)?.find(row => row.apiKeyId === "k1")?.revokedAt).toBeNull();
	});

	it("patches revokedAt on the cached row while the request is in flight", async () => {
		let release!: () => void;
		svc.revokeApiKey.mockReturnValue(new Promise(resolve => { release = () => resolve({ success: true } as never); }));
		const { Wrapper, client } = createWrapper();
		client.setQueryData(apiKeyKeys.lists(), keys());
		const { result } = renderHook(() => useRevokeApiKey(), { wrapper: Wrapper });
		const done = result.current.mutateAsync({ apiKeyId: "k1" });
		await waitFor(() => expect(read(client)?.find(row => row.apiKeyId === "k1")?.revokedAt).toBeTruthy());
		expect(read(client)?.find(row => row.apiKeyId === "k2")?.revokedAt).toBeNull();
		release();
		await done;
	});

	it("removes a key row at once and restores it when removal fails", async () => {
		svc.removeApiKey.mockRejectedValue(new Error("nope"));
		const { Wrapper, client } = createWrapper();
		client.setQueryData(apiKeyKeys.lists(), keys());
		const { result } = renderHook(() => useRemoveApiKey(), { wrapper: Wrapper });
		await expect(result.current.mutateAsync("k1")).rejects.toThrow("nope");
		expect(read(client)?.map(row => row.apiKeyId).sort()).toEqual(["k1", "k2"]);
	});

	it("keeps the row removed after a successful removal", async () => {
		svc.removeApiKey.mockResolvedValue({ success: true } as never);
		const { Wrapper, client } = createWrapper();
		client.setQueryData(apiKeyKeys.lists(), keys());
		const { result } = renderHook(() => useRemoveApiKey(), { wrapper: Wrapper });
		await result.current.mutateAsync("k1");
		expect(read(client)?.map(row => row.apiKeyId)).toEqual(["k2"]);
	});
});
