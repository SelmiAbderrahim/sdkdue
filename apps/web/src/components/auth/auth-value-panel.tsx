/**
 * Shared presentation for the sign-in and sign-up pages: the value panel (what an account gives). The deadline-check
 * line shows only while that tab holds a hand-off (`lib/public-rules/handoff.ts`): its apps become listings on the first
 * dashboard visit.
 *
 * @module components/auth/auth-value-panel
 */

import { CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { readHandoff } from "@/lib/public-rules/handoff";
import { cn } from "@/lib/utils";

export type AuthValuePage = "login" | "signup";

/** The items of each page's value panel, in order (keys under `auth:<page>.valueItems`). */
export const AUTH_VALUE_ITEMS: Readonly<Record<AuthValuePage, readonly string[]>> = {
	login: ["portfolio", "reminders", "register"],
	signup: ["listings", "reminders", "register"],
};

/** The aside beside the form (wide screens only; the form carries everything a person needs). */
export function AuthValuePanel({ page, className }: { page: AuthValuePage; className?: string }) {
	const { t } = useTranslation("auth");
	const headingId = `auth-value-${page}`;
	// Read after mount: storage is never touched during the first render.
	const [fromCheck, setFromCheck] = useState(false);
	useEffect(() => { if (page === "signup") setFromCheck(readHandoff() !== null); }, [page]);
	const items = fromCheck ? [...AUTH_VALUE_ITEMS[page], "fromCheck"] : AUTH_VALUE_ITEMS[page];
	return (
		<aside
			aria-labelledby={headingId}
			className={cn("hidden rounded-lg border bg-primary p-8 text-primary-foreground lg:block", className)}
		>
			<p className="font-mono text-xs uppercase tracking-[0.16em]">SDKDue</p>
			<h2 id={headingId} className="font-display mt-4 text-3xl font-medium leading-tight">
				{t(`auth:${page}.valueTitle`)}
			</h2>
			<ul className="mt-8 space-y-4 text-sm">
				{items.map((item) => (
					<li key={item} className="flex items-start gap-3">
						<CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
						<span>{t(`auth:${page}.valueItems.${item}`)}</span>
					</li>
				))}
			</ul>
		</aside>
	);
}
