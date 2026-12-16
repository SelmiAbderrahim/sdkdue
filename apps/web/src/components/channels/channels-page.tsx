/**
 * The account's notification channels: add, edit, switch off, test, remove.
 *
 * @module components/channels/channels-page
 */

import { BellRing, Loader2, Mail, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { HelpLink } from "@/components/help/help-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useChannels, useRemoveChannel, useTestChannel, useUpdateChannel } from "@/hooks/channels/useChannels";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { useSession } from "@/lib/auth-client";
import { requestConfirmation } from "@/lib/confirmation";
import { guideTarget } from "@/lib/guide/entry";
import { toast } from "@/lib/toast";
import type { NotificationChannel } from "@/types/channel";

import { ChannelFormDialog } from "./channel-form-dialog";

export function ChannelsPage() {
	const { t } = useTranslation("channels");
	useDocumentTitle(t("title"));
	const channels = useChannels();
	const update = useUpdateChannel();
	const remove = useRemoveChannel();
	const test = useTestChannel();
	/** `undefined` closed, `null` adding, a channel while editing. */
	const [editing, setEditing] = useState<NotificationChannel | null | undefined>(undefined);
	const rows = channels.data ?? [];
	const accountEmail = useSession().data?.user.email;

	const failed = (error: unknown, key: string) => toast.error(extractErrorMessage(error, t(key)));

	const sendTest = async (channel: NotificationChannel) => {
		try {
			const result = await test.mutateAsync(channel.channelId);
			if (result.status === "sent") toast.success(t("test.sent"));
			else if (result.status === "logged") toast.message(t("test.logged"));
			else toast.error(t(`test.failed.${result.reason}`, { status: result.httpStatus ?? "—" }));
		} catch (error) {
			failed(error, "toast.testError");
		}
	};

	const removeChannel = async (channel: NotificationChannel) => {
		if (!(await requestConfirmation(t("remove.description", { name: channel.name }), { title: t("remove.title"), action: t("remove.action") }))) return;
		try {
			await remove.mutateAsync(channel.channelId);
			toast.success(t("toast.removed"));
		} catch (error) {
			failed(error, "toast.removeError");
		}
	};

	const addButton = (
		<Button className="min-h-11 w-full shrink-0 sm:w-auto" onClick={() => setEditing(null)} {...guideTarget("channels.add")}>
			<Plus className="h-4 w-4" aria-hidden="true" />
			{t("add")}
		</Button>
	);

	return (
		<div className="flex app-page flex-col gap-6">
			<header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h1 className="app-title">{t("title")}</h1>
					<p className="text-sm text-muted-foreground">{t("description")}</p>
				</div>
				<div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
					<HelpLink topic="reminders" />
					{rows.length > 0 && addButton}
				</div>
			</header>

			{channels.error && (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
					<p className="min-w-0 flex-1 text-sm">{t("loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void channels.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			)}

			{/* The built-in destination: every reminder goes to the account address.
			    Read-only, no actions, and not one of the account's channels. */}
			<section aria-labelledby="channel-builtin-heading" className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-card-foreground sm:px-5" data-channel-builtin>
				<div className="flex flex-wrap items-center gap-2">
					<Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
					<h2 id="channel-builtin-heading" className="text-base font-semibold">{t("builtIn.title")}</h2>
					<Badge variant="outline" className="rounded-chip">{t("types.email")}</Badge>
					<Badge variant="outline" className="rounded-chip">{t("builtIn.active")}</Badge>
				</div>
				{accountEmail && <p className="break-all text-sm"><bdi dir="ltr" className="data">{accountEmail}</bdi></p>}
				<p className="text-sm text-muted-foreground">{t("builtIn.note")}</p>
			</section>

			{channels.isLoading ? (
				<div className="grid gap-3" aria-hidden="true" data-channels-loading><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
			) : !channels.error && rows.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center">
					<BellRing className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
					<p className="text-sm text-muted-foreground">{t("empty")}</p>
					{addButton}
				</div>
			) : (
				<ul className="flex flex-col divide-y rounded-lg border bg-card text-card-foreground">
					{rows.map((channel) => {
						const testing = test.isPending && test.variables === channel.channelId;
						return (
							<li key={channel.channelId} className="flex flex-col gap-3 p-4 sm:px-5">
								<div className="flex flex-wrap items-center justify-between gap-3">
									<div className="flex min-w-0 flex-wrap items-center gap-2">
										<h2 className="break-words text-base font-semibold"><bdi>{channel.name}</bdi></h2>
										<Badge variant="outline" className="rounded-chip">{t(`types.${channel.type}`)}</Badge>
										{!channel.enabled && <Badge variant="secondary" className="rounded-chip">{t("off")}</Badge>}
									</div>
									<label className="flex min-h-11 items-center gap-2 text-sm">
										<span>{t("enabled")}</span>
										<Switch
											aria-label={t("enabledFor", { name: channel.name })}
											checked={channel.enabled}
											disabled={update.isPending}
											onCheckedChange={(enabled) => update.mutate({ channelId: channel.channelId, enabled }, { onError: (error) => failed(error, "toast.saveError") })}
										/>
									</label>
								</div>
								{channel.destination ? (
									<p className="break-all text-sm text-muted-foreground"><bdi dir="ltr" className="data">{channel.destination}</bdi></p>
								) : channel.recipients.length === 0 ? (
									<p className="text-sm text-muted-foreground">{t("accountAddress")}</p>
								) : (
									<ul className="flex flex-col gap-1 text-sm">
										{channel.recipients.map((recipient) => (
											<li key={recipient.email} className="flex flex-wrap items-center gap-2">
												<bdi dir="ltr" className="data break-all">{recipient.email}</bdi>
												<Badge variant="outline" className="rounded-chip">{t(recipient.confirmed ? "confirmed" : "pending")}</Badge>
											</li>
										))}
									</ul>
								)}
								<div className="flex flex-wrap gap-2">
									<Button variant="outline" className="min-h-11" disabled={test.isPending} aria-label={`${t("test.button")}: ${channel.name}`} onClick={() => void sendTest(channel)}>
										{testing && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
										{t("test.button")}
									</Button>
									<Button variant="ghost" className="min-h-11" aria-label={`${t("common:actions.edit")}: ${channel.name}`} onClick={() => setEditing(channel)}>{t("common:actions.edit")}</Button>
									<Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" aria-label={`${t("remove.action")}: ${channel.name}`} onClick={() => void removeChannel(channel)}>{t("remove.action")}</Button>
								</div>
							</li>
						);
					})}
				</ul>
			)}

			{editing !== undefined && <ChannelFormDialog channel={editing} onClose={() => setEditing(undefined)} />}
		</div>
	);
}
