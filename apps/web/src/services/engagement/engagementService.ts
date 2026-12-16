import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@sdkdue/server/trpc";
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import { trpcMutation, trpcQuery } from "@/lib/api/trpc";

/** The signed-in account's preferences kept on the server. */
export interface AccountPreferences {
	setupChecklistDismissed: boolean;
	locale: string | null;
	/** The "Guide me" button shows (Preferences). */
	guideLauncher: boolean;
	/** Live guides finished at least once. */
	guidesCompleted: LiveGuideId[];
}

/**
 * The first-run setup checklist's steps (`engagement.setupProgress`), inferred from the server: each step stays done
 * once it was seen complete, and `listings` is the best count reached.
 */
export type SetupProgress = inferRouterOutputs<AppRouter>["engagement"]["setupProgress"];

export const EngagementService = {
	preferences(): Promise<AccountPreferences> {
		return trpcQuery<AccountPreferences>("engagement", "preferences");
	},
	setupProgress(): Promise<SetupProgress> {
		return trpcQuery<SetupProgress>("engagement", "setupProgress");
	},
	dismissSetupChecklist(): Promise<AccountPreferences> {
		return trpcMutation<AccountPreferences>("engagement", "dismissSetupChecklist");
	},
	syncLocale(locale: "en" | "ar" | "fr" | "de" | "es"): Promise<{ locale: string }> {
		return trpcMutation<{ locale: string }>("engagement", "syncLocale", { locale });
	},
	setGuideLauncher(shown: boolean): Promise<AccountPreferences> {
		return trpcMutation<AccountPreferences>("engagement", "setGuideLauncher", { shown });
	},
	completeGuide(id: LiveGuideId): Promise<AccountPreferences> {
		return trpcMutation<AccountPreferences>("engagement", "completeGuide", { id });
	},
};
