/**
 * After the first sign-in, turns the apps kept by the public deadline check (`lib/public-rules/handoff`) into
 * listings with one target each, through the portfolio's create mutation. The hand-off is cleared before the first
 * request, so a reload never creates them twice. One toast says how many were added and, when some were not, how
 * many and why (already in the portfolio, the plan's listing limit, or another failure). Renders nothing.
 *
 * Mounted once on the portfolio page (`/dashboard`).
 *
 * @module components/portfolio/deadline-check-import
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useCreateListing } from "@/hooks/portfolio/usePortfolio";
import { formattingLocale } from "@/lib/formatting-locale";
import { clearHandoff, readHandoff, type HandoffApp } from "@/lib/public-rules/handoff";
import { toast } from "@/lib/toast";

export type SkipReason = "duplicate" | "limit" | "failed";

export interface ImportOutcome {
	created: number;
	skipped: Record<SkipReason, number>;
}

function errorCode(error: unknown): string | undefined {
	const data = typeof error === "object" && error !== null ? (error as { data?: { code?: unknown; validationErrors?: unknown } }).data : undefined;
	if (!data || data.validationErrors) return undefined;
	return typeof data.code === "string" ? data.code : undefined;
}

/** Why the server refused one app: a package already in the account (CONFLICT), the plan's limit (BAD_REQUEST), else a failure. */
export function skipReason(error: unknown): SkipReason {
	const code = errorCode(error);
	if (code === "CONFLICT") return "duplicate";
	if (code === "BAD_REQUEST") return "limit";
	return "failed";
}

/** Create each app in order; once the plan's limit is reached, the rest are counted against it without a request. */
export async function importApps(apps: readonly HandoffApp[], create: (app: HandoffApp) => Promise<unknown>): Promise<ImportOutcome> {
	const outcome: ImportOutcome = { created: 0, skipped: { duplicate: 0, limit: 0, failed: 0 } };
	for (const app of apps) {
		if (outcome.skipped.limit > 0) {
			outcome.skipped.limit += 1;
			continue;
		}
		try {
			await create(app);
			outcome.created += 1;
		} catch (error) {
			outcome.skipped[skipReason(error)] += 1;
		}
	}
	return outcome;
}

export const skippedTotal = (outcome: ImportOutcome): number => outcome.skipped.duplicate + outcome.skipped.limit + outcome.skipped.failed;

export function DeadlineCheckImport() {
	const { t, i18n } = useTranslation("portfolio");
	const create = useCreateListing();
	const started = useRef(false);
	// The latest render's tools, so the one-time run below never needs to re-run when they change.
	const latest = useRef({ t, language: i18n.language, mutateAsync: create.mutateAsync });
	latest.current = { t, language: i18n.language, mutateAsync: create.mutateAsync };

	useEffect(() => {
		if (started.current) return;
		started.current = true;
		const handoff = readHandoff();
		if (!handoff) return;
		clearHandoff();
		void importApps(handoff.apps, (app) =>
			latest.current.mutateAsync({ title: app.title, packageName: app.packageName, targets: [{ formFactor: app.formFactor, targetSdk: app.targetSdk }] }),
		).then((outcome) => {
			const { t: translate, language } = latest.current;
			const skipped = skippedTotal(outcome);
			const parts = (["duplicate", "limit", "failed"] as const).filter((reason) => outcome.skipped[reason] > 0).map((reason) => translate(`deadlineCheckImport.reason.${reason}`, { count: outcome.skipped[reason] }));
			const head = outcome.created > 0 ? translate("deadlineCheckImport.created", { count: outcome.created }) : translate("deadlineCheckImport.noneCreated");
			// The title carries no full stop; what was skipped is the toast's description.
			const description = parts.length ? translate("deadlineCheckImport.skipped", { reasons: new Intl.ListFormat(formattingLocale(language), { type: "conjunction" }).format(parts) }) : undefined;
			const show = !skipped ? toast.success : outcome.created > 0 ? toast.warning : toast.error;
			if (description) show(head, { description });
			else show(head);
		});
	}, []);

	return null;
}
