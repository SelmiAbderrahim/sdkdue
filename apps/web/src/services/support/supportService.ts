/**
 * Support service — wraps the `support.*` tRPC router.
 *
 * @module services/support/supportService
 */

import { trpcMutation, trpcQuery } from "@/lib/api/trpc";
import type {
	SupportInfo,
	SupportSubmitInput,
	SupportSubmitResult,
} from "@/types/support";

export const SupportService = {
	/** Whether support is offered here. */
	async getInfo(): Promise<SupportInfo> {
		return trpcQuery<SupportInfo>("support", "info");
	},

	/** Submit a one-way support request. */
	async submit(input: SupportSubmitInput): Promise<SupportSubmitResult> {
		return trpcMutation<SupportSubmitResult>("support", "submit", input);
	},
};
