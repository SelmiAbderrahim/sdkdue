/**
 * The one place a deadline status is drawn: icon, label and colour together, so no two
 * statuses differ by colour alone. Labels are sentence case, 12 px, weight 600; `unverified` is a card-coloured
 * chip with a dashed border in its foreground colour.
 *
 * @module components/portfolio/deadline-status
 */

import { ArrowRightToLine, ArrowUpToLine, Check, Clock, Minus, TriangleAlert, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import type { DeadlineStatus as Status } from "@sdkdue/db/listing-constants";

import { cn } from "@/lib/utils";

/** A question mark inside a dashed outline: "we do not know yet". */
function UnverifiedIcon({ className, ...props }: LucideProps) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} {...(props as object)}>
			<circle cx="12" cy="12" r="10" strokeDasharray="3.2 2.6" />
			<path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.3-2.5 3.9" />
			<path d="M12 17.2h.01" />
		</svg>
	);
}

export const STATUS_ICONS: Record<Status, ComponentType<LucideProps>> = {
	compliant: Check,
	due: Clock,
	overdue: TriangleAlert,
	extended: ArrowRightToLine,
	update_blocked: ArrowUpToLine,
	exempt: Minus,
	unverified: UnverifiedIcon,
};

/** Tailwind classes per status; tokens only (`--status-<name>` and its foreground). */
export const STATUS_CLASSES: Record<Status, string> = {
	compliant: "bg-status-compliant text-status-compliant-foreground border-transparent",
	due: "bg-status-due text-status-due-foreground border-transparent",
	overdue: "bg-status-overdue text-status-overdue-foreground border-transparent",
	extended: "bg-status-extended text-status-extended-foreground border-transparent",
	update_blocked: "bg-status-update-blocked text-status-update-blocked-foreground border-transparent",
	exempt: "bg-status-exempt text-status-exempt-foreground border-transparent",
	unverified: "bg-status-unverified text-status-unverified-foreground border-dashed border-status-unverified-foreground",
};

/** Icons that point along the line of reading mirror in RTL. */
const MIRRORED: ReadonlySet<Status> = new Set(["extended"]);

export function StatusIcon({ status, className }: { status: Status; className?: string }) {
	const Icon = STATUS_ICONS[status];
	return <Icon aria-hidden="true" focusable="false" className={cn("size-3.5 shrink-0", MIRRORED.has(status) && "rtl:scale-x-[-1]", className)} />;
}

export function DeadlineStatus({
	status,
	className,
	label,
	needsConfirmation = 0,
}: {
	status: Status;
	className?: string;
	/** Replaces the status word (counts in tiles); the status word stays the accessible name's start. */
	label?: string;
	/**
	 * A listing headline's unverified targets. When the headline outranks them (decision: the listing order), the chip
	 * is followed by "· n items need confirmation" as plain text, never a second badge.
	 */
	needsConfirmation?: number;
}) {
	const { t } = useTranslation("common");
	const word = t(`deadlineStatus.${status}`);
	const chip = (
		<span
			data-status={status}
			className={cn("inline-flex min-h-6 max-w-full items-center gap-1.5 whitespace-nowrap rounded-chip border px-2 py-0.5 text-xs font-semibold leading-4", STATUS_CLASSES[status], className)}
		>
			<StatusIcon status={status} />
			<span className="truncate">{label ?? word}</span>
		</span>
	);
	if (needsConfirmation <= 0 || status === "unverified") return chip;
	return (
		<span data-needs-confirmation={needsConfirmation} className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5">
			{chip}
			<span className="text-xs text-muted-foreground">
				<span aria-hidden="true">· </span>
				{t("deadline.needsConfirmation", { count: needsConfirmation })}
			</span>
		</span>
	);
}
