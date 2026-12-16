/**
 * Add or edit one notification channel. Destinations are write-only: an edit
 * leaves them blank and sends only what was typed. A new webhook's signing
 * secret is shown once, here.
 *
 * @module components/channels/channel-form-dialog
 */

import { CHANNEL_TYPES, MAX_CHANNEL_RECIPIENTS } from "@sdkdue/db/validation-channel";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { CopyValue } from "./copy-value";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormErrorSummary, useFormValidation } from "@/components/ui/form-validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCreateChannel, useUpdateChannel } from "@/hooks/channels/useChannels";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { toast } from "@/lib/toast";
import type { ChannelType, CreateChannelInput, NotificationChannel, UpdateChannelInput } from "@/types/channel";

interface ChannelFormDialogProps {
	/** `null` adds a channel. */
	channel: NotificationChannel | null;
	onClose: () => void;
}

export const parseRecipients = (value: string) => [...new Set(value.split(/[\s,;،，]+/).map((entry) => entry.trim().toLowerCase()).filter(Boolean))];

const FIELD_IDS = {
	name: "channel-name",
	recipients: "channel-recipients",
	webhookUrl: "channel-webhook-url",
	botToken: "channel-bot-token",
	chatId: "channel-chat-id",
	url: "channel-url",
};

export function ChannelFormDialog({ channel, onClose }: ChannelFormDialogProps) {
	const { t } = useTranslation("channels");
	const create = useCreateChannel();
	const update = useUpdateChannel();
	const savedRecipients = channel?.recipients.map((recipient) => recipient.email).join("\n") ?? "";
	const initial = { type: channel?.type ?? ("email" as ChannelType), name: channel?.name ?? "", recipients: savedRecipients, webhookUrl: "", botToken: "", chatId: "", url: "" };
	const [values, setValues] = useState(initial);
	const [secret, setSecret] = useState<string | null>(null);
	const draft = useDraftComparison(values, initial, !secret);
	const validation = useFormValidation();
	const pending = create.isPending || update.isPending;
	const { type } = values;

	const set = (key: keyof typeof initial) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value }));

	const submit = async () => {
		if (pending) return;
		const recipients = parseRecipients(values.recipients);
		const tooMany = type === "email" && recipients.length > MAX_CHANNEL_RECIPIENTS;
		if (!validation.validate(tooMany ? [{ id: FIELD_IDS.recipients, message: t("form.tooMany", { count: MAX_CHANNEL_RECIPIENTS }) }] : [])) return;
		const name = values.name.trim();
		try {
			if (channel) {
				const input: UpdateChannelInput = { channelId: channel.channelId, name };
				if (type === "email" && values.recipients !== savedRecipients) input.recipients = recipients;
				for (const key of ["webhookUrl", "botToken", "chatId", "url"] as const) if (values[key].trim()) input[key] = values[key].trim();
				await update.mutateAsync(input);
				toast.success(t("toast.updated"));
				onClose();
				return;
			}
			const input: CreateChannelInput =
				type === "email" ? { type, name, ...(recipients.length ? { recipients } : {}) }
				: type === "telegram" ? { type, name, botToken: values.botToken.trim(), chatId: values.chatId.trim() }
				: type === "webhook" ? { type, name, url: values.url.trim() }
				: { type, name, webhookUrl: values.webhookUrl.trim() };
			const created = await create.mutateAsync(input);
			guideDid("channel-created");
			toast.success(t("toast.created"));
			if (created.signingSecret) {
				draft.accept();
				setSecret(created.signingSecret);
				return;
			}
			onClose();
		} catch (error) {
			if (!validation.server(error, FIELD_IDS)) toast.error(extractErrorMessage(error, t("toast.saveError")));
		}
	};

	const destination = (key: "webhookUrl" | "botToken" | "chatId" | "url", inputType: "url" | "text" | "password") => (
		<FormField className="form-field">
			<Label htmlFor={FIELD_IDS[key]}>{t(`form.${key}`)}</Label>
			<Input
				id={FIELD_IDS[key]}
				type={inputType}
				dir="ltr"
				autoComplete="off"
				spellCheck={false}
				required={!channel}
				validateOnBlur
				{...validation.field(FIELD_IDS[key], channel ? "channel-keep-hint" : undefined)}
				value={values[key]}
				onChange={set(key)}
			/>
		</FormField>
	);

	return (
		<Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
			<DialogContent hasUnsavedChanges={draft.dirty && !secret} className="sm:max-w-[var(--dialog-simple)]">
				<DialogHeader>
					<DialogTitle>{t(secret ? "secret.title" : channel ? "form.editTitle" : "form.addTitle")}</DialogTitle>
					<DialogDescription>{t(secret ? "secret.description" : "form.description")}</DialogDescription>
				</DialogHeader>

				{secret ? (
					<CopyValue secret value={secret} label={t("secret.label")} />
				) : (
					<form id="channel-form" {...draft.formProps} ref={validation.formRef} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }} className="grid gap-4">
						<FormErrorSummary issues={validation.issues} shown={validation.shown} />
						{!channel && (
							<FormField className="form-field" {...guideTarget("channel-form.type")}>
								<Label htmlFor="channel-type">{t("form.type")}</Label>
								<Select value={type} onValueChange={(value) => { validation.clear(); setValues((current) => ({ ...current, type: value as ChannelType })); }}>
									<SelectTrigger id="channel-type" aria-label={t("form.type")}><SelectValue /></SelectTrigger>
									<SelectContent>
										{CHANNEL_TYPES.map((value) => (
											<SelectItem key={value} value={value}>{t(`types.${value}`)}</SelectItem>
										))}
									</SelectContent>
								</Select>
							</FormField>
						)}
						<FormField className="form-field" {...guideTarget("channel-form.name")}>
							<Label htmlFor={FIELD_IDS.name}>{t("form.name")}</Label>
							<Input id={FIELD_IDS.name} required validateOnBlur maxLength={100} {...validation.field(FIELD_IDS.name)} value={values.name} onChange={set("name")} />
						</FormField>
						{channel && type !== "email" && <p id="channel-keep-hint" className="text-sm text-muted-foreground">{t("form.keepHint")}</p>}
						{type === "email" && (
							<FormField className="form-field">
								<Label htmlFor={FIELD_IDS.recipients} optional>{t("form.recipients")}</Label>
								<Textarea id={FIELD_IDS.recipients} dir="ltr" rows={3} {...validation.field(FIELD_IDS.recipients, "channel-recipients-help")} value={values.recipients} onChange={set("recipients")} />
								<p id="channel-recipients-help" className="text-sm text-muted-foreground">{t("form.recipientsHelp")}</p>
							</FormField>
						)}
						{(type === "slack" || type === "discord") && destination("webhookUrl", "url")}
						{type === "telegram" && <>{destination("botToken", "password")}{destination("chatId", "text")}</>}
						{type === "webhook" && destination("url", "url")}
					</form>
				)}

				<DialogFooter>
					{secret ? (
						<Button className="h-[44px]" onClick={onClose}>{t("secret.done")}</Button>
					) : (
						<>
							<Button variant="outline" data-dialog-discard className="h-[44px]" onClick={onClose}>{t("common:actions.cancel")}</Button>
							<Button type="submit" form="channel-form" className="h-[44px]" disabled={pending || (Boolean(channel) && !draft.dirty)} {...guideTarget("channel-form.submit")}>
								{pending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
								{t(channel ? "form.save" : "form.add")}
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
