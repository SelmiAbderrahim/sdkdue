/** Query keys of the API-key manager. */
export const apiKeyKeys = {
	all: ["apiKeys"] as const,
	lists: () => [...apiKeyKeys.all, "list"] as const,
};
