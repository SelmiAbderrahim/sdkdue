/** Query keys of the account's engagement preferences. */
export const engagementKeys = {
	all: ["engagement"] as const,
	preferences: (ownerId?: string) => [...engagementKeys.all, "preferences", ownerId] as const,
	/** Every account's setup progress: what a listing, reminder, channel or export write invalidates. */
	setupProgresses: () => [...engagementKeys.all, "setupProgress"] as const,
	setupProgress: (ownerId?: string) => [...engagementKeys.setupProgresses(), ownerId] as const,
};
