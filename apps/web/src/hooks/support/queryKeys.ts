/**
 * Support React Query key factory.
 *
 * Single source of truth for support-related query keys. Always use this
 * factory; never build ad-hoc keys.
 *
 * @module hooks/support/queryKeys
 */

export const supportKeys = {
	all: () => ["support"] as const,

	info: () => [...supportKeys.all(), "info"] as const,
} as const;
