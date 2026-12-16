/**
 * Support React Query hooks.
 *
 * @module hooks/support/useSupport
 */

import { useMutation, useQuery } from "@tanstack/react-query";

import { SupportService } from "@/services/support/supportService";
import type { SupportSubmitInput } from "@/types/support";

import { supportKeys } from "./queryKeys";

/** Whether this deployment offers support (drives the navigation entry and the dialog). */
export function useSupportInfo(options?: { enabled?: boolean }) {
	return useQuery({
		queryKey: supportKeys.info(),
		queryFn: () => SupportService.getInfo(),
		enabled: options?.enabled !== false,
		staleTime: 1000 * 60,
	});
}

/** Submit a support request (one-way; no cache to invalidate). */
export function useSubmitSupportRequest() {
	return useMutation({
		mutationFn: (input: SupportSubmitInput) => SupportService.submit(input),
	});
}
