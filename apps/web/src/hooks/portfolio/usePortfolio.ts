/**
 * Portfolio hooks: React Query over `PortfolioService`. Every write invalidates only what it changes: a
 * listing write refreshes the listing queries (list, detail, events); developer accounts and the reminder plan
 * have their own keys.
 *
 * @module hooks/portfolio/usePortfolio
 */

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { engagementKeys } from "@/hooks/engagement/queryKeys";
import { PortfolioService } from "@/services/portfolio/portfolioService";
import type {
	AddEvidenceInput,
	UpdateEvidenceInput,
	AddExtensionInput,
	CreateDeveloperAccountInput,
	CreateListingInput,
	ListingListInput,
	RegisterExportInput,
	UpdateDeveloperAccountInput,
	UpdateExtensionInput,
	UpdateListingInput,
	UpdateReminderPlanInput,
	UpsertTargetInput,
} from "@/types/portfolio";

import { portfolioKeys } from "./queryKeys";

export const LISTING_EVENTS_PAGE = 25;

export function useListings(input: ListingListInput) {
	return useQuery({
		queryKey: portfolioKeys.list(input),
		queryFn: ({ signal }) => PortfolioService.listListings(input, signal),
		placeholderData: keepPreviousData,
		staleTime: 30_000,
	});
}

export function useListing(listingId: string) {
	return useQuery({ queryKey: portfolioKeys.detail(listingId), queryFn: () => PortfolioService.getListing(listingId), enabled: Boolean(listingId), staleTime: 30_000 });
}

export function useListingEvents(listingId: string, page: number, options?: { enabled?: boolean }) {
	return useQuery({
		queryKey: portfolioKeys.events(listingId, page),
		queryFn: () => PortfolioService.listEvents(listingId, LISTING_EVENTS_PAGE, page * LISTING_EVENTS_PAGE),
		enabled: Boolean(listingId) && options?.enabled !== false,
		placeholderData: keepPreviousData,
	});
}

/** One shape for every listing write: run it, then refresh the listing queries (and the usage). */
function useListingWrite<I, R>(write: (input: I) => Promise<R>, onSuccess?: (result: R, input: I) => void) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: write,
		onSuccess: (result, input) => onSuccess?.(result, input),
		onSettled: () => {
			void client.invalidateQueries({ queryKey: portfolioKeys.listings() });
			// The setup checklist counts active listings.
			void client.invalidateQueries({ queryKey: engagementKeys.setupProgresses() });
		},
	});
}

export const useCreateListing = () =>
	useListingWrite((input: CreateListingInput) => PortfolioService.createListing(input));
export const useUpdateListing = () => useListingWrite((input: UpdateListingInput) => PortfolioService.updateListing(input));
export const useArchiveListing = () => useListingWrite((listingId: string) => PortfolioService.archiveListing(listingId));
export const useRestoreListing = () => useListingWrite((listingId: string) => PortfolioService.restoreListing(listingId));
export const useRemoveListing = () => useListingWrite((listingId: string) => PortfolioService.removeListing(listingId));
export const useBulkArchiveListings = () => useListingWrite((listingIds: string[]) => PortfolioService.bulkArchive(listingIds));
export const useBulkRemoveListings = () => useListingWrite((listingIds: string[]) => PortfolioService.bulkRemove(listingIds));
export const useUpsertTarget = () => useListingWrite((input: UpsertTargetInput) => PortfolioService.upsertTarget(input));
export const useRemoveTarget = () => useListingWrite((listingTargetId: string) => PortfolioService.removeTarget(listingTargetId));
// An extension claim recorded or changed (`requested` → `approved`): its state only, never the note or the dates.
export const useAddExtension = () =>
	useListingWrite((input: AddExtensionInput) => PortfolioService.addExtension(input));
export const useUpdateExtension = () =>
	useListingWrite((input: UpdateExtensionInput) => PortfolioService.updateExtension(input));
export const useRemoveExtension = () => useListingWrite((extensionId: string) => PortfolioService.removeExtension(extensionId));
// Evidence attached to a listing: its kind only, never the URL, the note or the claimed level.
export const useAddEvidence = () =>
	useListingWrite((input: AddEvidenceInput) => PortfolioService.addEvidence(input));
export const useUpdateEvidence = () => useListingWrite((input: UpdateEvidenceInput) => PortfolioService.updateEvidence(input));
export const useRemoveEvidence = () => useListingWrite((evidenceId: string) => PortfolioService.removeEvidence(evidenceId));

export function useDeveloperAccounts() {
	return useQuery({ queryKey: portfolioKeys.developerAccounts(), queryFn: () => PortfolioService.listDeveloperAccounts(), staleTime: 60_000 });
}

function useDeveloperAccountWrite<I, R>(write: (input: I) => Promise<R>, onSuccess?: () => void) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: write,
		onSuccess: () => onSuccess?.(),
		onSettled: () => {
			void client.invalidateQueries({ queryKey: portfolioKeys.developerAccounts() });
			// A rename or a removal changes the label every listing shows.
			void client.invalidateQueries({ queryKey: portfolioKeys.listings() });
		},
	});
}

export const useCreateDeveloperAccount = () =>
	useDeveloperAccountWrite((input: CreateDeveloperAccountInput) => PortfolioService.createDeveloperAccount(input));
export const useUpdateDeveloperAccount = () => useDeveloperAccountWrite((input: UpdateDeveloperAccountInput) => PortfolioService.updateDeveloperAccount(input));
export const useRemoveDeveloperAccount = () => useDeveloperAccountWrite((developerAccountId: string) => PortfolioService.removeDeveloperAccount(developerAccountId));

export function useReminderPlan() {
	return useQuery({ queryKey: portfolioKeys.reminderPlan(), queryFn: () => PortfolioService.getReminderPlan(), staleTime: 60_000 });
}

export function useUpdateReminderPlan() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateReminderPlanInput) => PortfolioService.updateReminderPlan(input),
		onSuccess: (plan) => {
			client.setQueryData(portfolioKeys.reminderPlan(), plan);
			void client.invalidateQueries({ queryKey: engagementKeys.setupProgresses() });
		},
	});
}

/** "Send me a sample": today's picture to the account address. */
export function useSendSampleReminder() {
	return useMutation({
		mutationFn: () => PortfolioService.sendSampleReminder(),
	});
}

export function useReminderOwners(options?: { enabled?: boolean }) {
	return useQuery({ queryKey: portfolioKeys.owners(), queryFn: () => PortfolioService.listOwners(), staleTime: 30_000, enabled: options?.enabled !== false });
}

function useOwnerWrite(write: (email: string) => Promise<unknown>) {
	const client = useQueryClient();
	return useMutation({ mutationFn: write, onSuccess: () => void client.invalidateQueries({ queryKey: portfolioKeys.owners() }) });
}

export const useRequestOwnerConfirmation = () => useOwnerWrite((email) => PortfolioService.requestOwner(email));
export const useRevokeOwner = () => useOwnerWrite((email) => PortfolioService.revokeOwner(email));

/** The listing's Reminders tab: stages sent, skipped and upcoming. */
export function useListingReminders(listingId: string, options?: { enabled?: boolean }) {
	return useQuery({ queryKey: portfolioKeys.reminders(listingId), queryFn: () => PortfolioService.listingReminders(listingId), enabled: Boolean(listingId) && options?.enabled !== false, staleTime: 30_000 });
}

/** Export the register. */
export function useExportRegister() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ format, input }: { format: "csv" | "pdf"; input: RegisterExportInput }) => PortfolioService.exportRegister(format, input),
		onSuccess: () => void client.invalidateQueries({ queryKey: engagementKeys.setupProgresses() }),
	});
}

export function useImportTemplate(options?: { enabled?: boolean }) {
	return useQuery({ queryKey: portfolioKeys.importTemplate(), queryFn: () => PortfolioService.importTemplate(), staleTime: Number.POSITIVE_INFINITY, enabled: options?.enabled !== false });
}

export function usePreviewImport() {
	return useMutation({ mutationFn: (csv: string) => PortfolioService.previewImport(csv) });
}

export const useApplyImport = () => useListingWrite(({ csv, token }: { csv: string; token: string }) => PortfolioService.applyImport(csv, token));

export function usePolicyRules() {
	return useQuery({ queryKey: portfolioKeys.policyRules(), queryFn: () => PortfolioService.policyRules(), staleTime: 10 * 60_000 });
}
