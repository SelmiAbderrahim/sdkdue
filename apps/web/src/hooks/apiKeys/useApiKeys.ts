/**
 * API Key Hooks — React Query hooks for the public-API key manager.
 *
 * @module hooks/apiKeys/useApiKeys
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiKeyKeys } from "./queryKeys";
import { ApiKeyService } from "@/services/apiKeys/apiKeyService";
import type { CreateApiKeyInput } from "@/types/apiKey";
import { removeCachedRows } from "@/lib/optimistic-cache";

/** List the current user's API keys. */
export function useApiKeys(options?: { enabled?: boolean }) {
	return useQuery({
		queryKey: apiKeyKeys.lists(),
		queryFn: () => ApiKeyService.listApiKeys(),
		enabled: options?.enabled !== false,
		staleTime: 1000 * 30,
	});
}

/** Create a key. The returned `plaintext` is shown to the user exactly once. */
export function useCreateApiKey() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: CreateApiKeyInput) =>
			ApiKeyService.createApiKey(input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: apiKeyKeys.lists() });
		},
	});
}

/** Revoke a key. */
export function useRevokeApiKey() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({ apiKeyId }: { apiKeyId: string }) =>
			ApiKeyService.revokeApiKey(apiKeyId),
		onMutate: async ({ apiKeyId }) => {
      const key = apiKeyKeys.lists();
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Awaited<ReturnType<typeof ApiKeyService.listApiKeys>>>(key);
      queryClient.setQueryData(key, previous?.map(row => row.apiKeyId === apiKeyId ? { ...row, revokedAt: new Date().toISOString() } : row));
      return () => queryClient.setQueryData(key, previous);
    },
		onError: (_error, _input, rollback) => rollback?.(),
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: apiKeyKeys.lists() });
		},
	});
}

export function useRemoveApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (apiKeyId: string) => ApiKeyService.removeApiKey(apiKeyId),
    onMutate: apiKeyId => removeCachedRows<Awaited<ReturnType<typeof ApiKeyService.listApiKeys>>[number]>(client, apiKeyKeys.lists(), row => row.apiKeyId === apiKeyId),
    onError: (_error, _id, rollback) => rollback?.(),
    onSettled: () => client.invalidateQueries({ queryKey: apiKeyKeys.lists() }),
  });
}
