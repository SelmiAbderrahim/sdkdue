/**
 * The parts of `/dashboard/settings/reminders` that act at once rather than through the plan's Save:
 *
 * - **Owner addresses**: every owner email the portfolio names, with its confirmation state (not confirmed, link
 *   sent, confirmed). An owner receives reminders only once they confirm through the one-time link; the account
 *   can send the link again or remove a confirmation.
 * - **Send me a sample**: today's picture to the account address, once per press (three an hour).
 *
 * @module components/settings/reminder-extras
 */

import { Loader2, MailCheck, Send } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useReminderOwners, useRequestOwnerConfirmation, useRevokeOwner, useSendSampleReminder } from "@/hooks/portfolio/usePortfolio";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { requestConfirmation } from "@/lib/confirmation";
import { formatDate } from "@/lib/date-format";
import { toast } from "@/lib/toast";
import type { OwnerAddress } from "@/types/portfolio";

function OwnerRow({ owner }: { owner: OwnerAddress }) {
	const { t, i18n } = useTranslation("settings");
	const request = useRequestOwnerConfirmation();
	const revoke = useRevokeOwner();

	const send = async () => {
		try {
			await request.mutateAsync(owner.email);
			toast.success(t("reminders.owners.sent"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("reminders.owners.sendError")));
		}
	};
	const remove = async () => {
		if (!(await requestConfirmation(t("reminders.owners.removeBody"), { title: t("reminders.owners.removeTitle"), action: t("reminders.owners.remove") }))) return;
		try {
			await revoke.mutateAsync(owner.email);
			toast.success(t("reminders.owners.removed"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("reminders.owners.removeError")));
		}
	};

	const when = owner.state === "confirmed" ? owner.confirmedAt : owner.requestedAt;
	return (
		<li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between" data-owner-state={owner.state}>
			<div className="flex min-w-0 flex-col gap-1">
				<span className="data break-all text-sm" dir="ltr">{owner.email}</span>
				<span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
					<Badge variant={owner.state === "confirmed" ? "outline" : "secondary"} className="rounded-chip">{t(`reminders.owners.state.${owner.state}`)}</Badge>
					<span>{t("reminders.owners.listings", { listings: owner.listings })}</span>
					{when && <span>{t(`reminders.owners.when.${owner.state === "confirmed" ? "confirmed" : "sent"}`, { date: formatDate(when, i18n.language, undefined, { dateStyle: "medium" }) })}</span>}
				</span>
			</div>
			<div className="flex flex-wrap gap-2">
				{owner.state !== "confirmed" && (
					<Button type="button" variant="outline" className="min-h-11" disabled={request.isPending} onClick={() => void send()}>
						{request.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <MailCheck aria-hidden="true" />}
						{t(owner.state === "pending" ? "reminders.owners.resend" : "reminders.owners.send")}
					</Button>
				)}
				{owner.state !== "unconfirmed" && (
					<Button type="button" variant="ghost" className="min-h-11" disabled={revoke.isPending} onClick={() => void remove()}>
						{t("reminders.owners.remove")}
					</Button>
				)}
			</div>
		</li>
	);
}

export function OwnerAddresses() {
	const { t } = useTranslation("settings");
	const owners = useReminderOwners();

	return (
		<section aria-labelledby="owner-addresses-heading" className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground" data-owner-addresses>
			<div className="flex flex-col gap-1">
				<h2 id="owner-addresses-heading" className="text-base font-semibold">{t("reminders.owners.title")}</h2>
				<p className="text-sm text-muted-foreground">{t("reminders.owners.description")}</p>
			</div>
			{owners.error ? (
				<div role="alert" className="flex flex-wrap items-center gap-3">
					<p className="min-w-0 flex-1 text-sm">{t("reminders.owners.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void owners.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			) : !owners.data ? (
				<Skeleton className="h-14" aria-hidden="true" />
			) : owners.data.length ? (
				<ul className="flex flex-col divide-y rounded-md border">
					{owners.data.map((owner) => <OwnerRow key={owner.email} owner={owner} />)}
				</ul>
			) : (
				<p className="text-sm text-muted-foreground">{t("reminders.owners.empty")}</p>
			)}
		</section>
	);
}

export function SampleReminder() {
	const { t } = useTranslation("settings");
	const sample = useSendSampleReminder();

	const send = async () => {
		try {
			const result = await sample.mutateAsync();
			if (result.status === "logged") toast.message(t("reminders.sample.logged"));
			else toast.success(t("reminders.sample.sent"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("reminders.sample.error")));
		}
	};

	return (
		<section aria-labelledby="sample-reminder-heading" className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:justify-between" data-sample-reminder>
			<div className="flex flex-col gap-1">
				<h2 id="sample-reminder-heading" className="text-base font-semibold">{t("reminders.sample.title")}</h2>
				<p className="text-sm text-muted-foreground">{t("reminders.sample.description")}</p>
			</div>
			<Button type="button" variant="outline" className="min-h-11 shrink-0" disabled={sample.isPending} onClick={() => void send()}>
				{sample.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send className="rtl:scale-x-[-1]" aria-hidden="true" />}
				{t("reminders.sample.action")}
			</Button>
		</section>
	);
}
