/**
 * Portfolio service: the account's listings, developer accounts, reminder plan, CSV import, the rule set and
 * over the session-authenticated tRPC routers.
 *
 * @module services/portfolio/portfolioService
 */

import { trpcMutation, trpcQuery } from "@/lib/api/trpc";
import type {
	AddEvidenceInput,
	UpdateEvidenceInput,
	AddExtensionInput,
	CreateDeveloperAccountInput,
	CreateListingInput,
	DeveloperAccount,
	ImportApplied,
	ImportPreview,
	ImportTemplate,
	ListingDetail,
	ListingEvents,
	ListingList,
	ListingListInput,
	PolicyRule,
	ListingReminders,
	OwnerAddress,
	RegisterExportInput,
	RegisterFile,
	ReminderPlan,
	SampleReminderResult,
	UpdateDeveloperAccountInput,
	UpdateExtensionInput,
	UpdateListingInput,
	UpdateReminderPlanInput,
	UpsertTargetInput,
} from "@/types/portfolio";

type Success = { success: true };

export const PortfolioService = {
	listListings: (input: ListingListInput, signal?: AbortSignal) => trpcQuery<ListingList>("listing", "list", input, signal ? { signal } : undefined),
	getListing: (listingId: string) => trpcQuery<ListingDetail>("listing", "one", { listingId }),
	listEvents: (listingId: string, limit: number, offset: number) => trpcQuery<ListingEvents>("listing", "events", { listingId, limit, offset }),
	createListing: (input: CreateListingInput) => trpcMutation<{ listingId: string }>("listing", "create", input),
	updateListing: (input: UpdateListingInput) => trpcMutation<unknown>("listing", "update", input),
	archiveListing: (listingId: string) => trpcMutation<unknown>("listing", "archive", { listingId }),
	restoreListing: (listingId: string) => trpcMutation<unknown>("listing", "restore", { listingId }),
	removeListing: (listingId: string) => trpcMutation<Success>("listing", "remove", { listingId }),
	bulkArchive: (listingIds: string[]) => trpcMutation<{ listingIds: string[] }>("listing", "bulkArchive", { listingIds }),
	bulkRemove: (listingIds: string[]) => trpcMutation<{ listingIds: string[] }>("listing", "bulkRemove", { listingIds }),
	upsertTarget: (input: UpsertTargetInput) => trpcMutation<unknown>("listing", "target.upsert", input),
	removeTarget: (listingTargetId: string) => trpcMutation<Success>("listing", "target.remove", { listingTargetId }),
	addExtension: (input: AddExtensionInput) => trpcMutation<unknown>("listing", "extension.add", input),
	updateExtension: (input: UpdateExtensionInput) => trpcMutation<unknown>("listing", "extension.update", input),
	removeExtension: (extensionId: string) => trpcMutation<Success>("listing", "extension.remove", { extensionId }),
	addEvidence: (input: AddEvidenceInput) => trpcMutation<unknown>("listing", "evidence.add", input),
	updateEvidence: (input: UpdateEvidenceInput) => trpcMutation<{ changed: boolean }>("listing", "evidence.update", input),
	removeEvidence: (evidenceId: string) => trpcMutation<Success>("listing", "evidence.remove", { evidenceId }),

	listDeveloperAccounts: () => trpcQuery<DeveloperAccount[]>("developerAccount", "list"),
	createDeveloperAccount: (input: CreateDeveloperAccountInput) => trpcMutation<{ developerAccountId: string }>("developerAccount", "create", input),
	updateDeveloperAccount: (input: UpdateDeveloperAccountInput) => trpcMutation<{ changed: boolean }>("developerAccount", "update", input),
	removeDeveloperAccount: (developerAccountId: string) => trpcMutation<Success>("developerAccount", "remove", { developerAccountId }),

	getReminderPlan: () => trpcQuery<ReminderPlan>("reminderPlan", "get"),
	updateReminderPlan: (input: UpdateReminderPlanInput) => trpcMutation<ReminderPlan>("reminderPlan", "update", input),
	sendSampleReminder: () => trpcMutation<SampleReminderResult>("reminderPlan", "sendSample"),
	listOwners: () => trpcQuery<OwnerAddress[]>("reminderPlan", "owners.list"),
	requestOwner: (email: string) => trpcMutation<Success>("reminderPlan", "owners.request", { email }),
	revokeOwner: (email: string) => trpcMutation<Success>("reminderPlan", "owners.revoke", { email }),
	listingReminders: (listingId: string) => trpcQuery<ListingReminders>("listing", "reminders", { listingId }),
	exportRegister: (format: "csv" | "pdf", input: RegisterExportInput) => trpcMutation<RegisterFile>("register", format === "csv" ? "exportCsv" : "exportPdf", input),

	importTemplate: () => trpcQuery<ImportTemplate>("import", "template"),
	previewImport: (csv: string) => trpcMutation<ImportPreview>("import", "preview", { csv }),
	applyImport: (csv: string, token: string) => trpcMutation<ImportApplied>("import", "applyPreview", { csv, token }),

	policyRules: () => trpcQuery<PolicyRule[]>("policy", "rules"),
};
