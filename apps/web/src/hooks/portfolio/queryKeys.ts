import type { ListingListInput } from "@/types/portfolio";

/** Query keys of the portfolio: one factory, no ad-hoc keys. */
export const portfolioKeys = {
	all: ["portfolio"] as const,
	listings: () => [...portfolioKeys.all, "listings"] as const,
	list: (input: ListingListInput) => [...portfolioKeys.listings(), "list", input] as const,
	details: () => [...portfolioKeys.listings(), "detail"] as const,
	detail: (listingId: string) => [...portfolioKeys.details(), listingId] as const,
	events: (listingId: string, page: number) => [...portfolioKeys.detail(listingId), "events", page] as const,
	reminders: (listingId: string) => [...portfolioKeys.detail(listingId), "reminders"] as const,
	developerAccounts: () => [...portfolioKeys.all, "developerAccounts"] as const,
	reminderPlan: () => [...portfolioKeys.all, "reminderPlan"] as const,
	owners: () => [...portfolioKeys.reminderPlan(), "owners"] as const,
	importTemplate: () => [...portfolioKeys.all, "importTemplate"] as const,
	policyRules: () => [...portfolioKeys.all, "policyRules"] as const,
};
