import { formattingLocale } from "@/lib/formatting-locale";
import { FormField } from "@/components/ui/form-field";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { FormErrorSummary, useFormValidation } from "@/components/ui/form-validation";
import { guideDid } from "@/lib/guide/entry";
/**
 * Contact-support dialog. A category and a message, emailed to this deployment's
 * support inbox. Offered only where `support.info` says the inbox exists.
 */

import { LifeBuoy, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSubmitSupportRequest } from "@/hooks/support/useSupport";
import type { SupportCategory } from "@/types/support";

const CATEGORIES: readonly SupportCategory[] = [
	"technical",
	"account",
	"other",
];

const CATEGORY_DEFAULTS: Record<SupportCategory, string> = {
	technical: "Technical",
	account: "Account",
	other: "Other",
};

interface ContactSupportDialogProps {
	initialCategory?: SupportCategory;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function ContactSupportDialog({
	initialCategory = "technical",
	open,
	onOpenChange,
}: ContactSupportDialogProps) {
	const { t, i18n } = useTranslation("common");
	const submit = useSubmitSupportRequest();
	const [category, setCategory] = useState<SupportCategory>(initialCategory);
	const [message, setMessage] = useState("");
  const submitting = useRef(false);
  const [error, setError] = useState("");
  // The dashboard's one form pattern: inline message, summary for two or more, focus on the first problem.
  const validation = useFormValidation();

	// What counts is the trimmed message: spaces and line breaks alone are no draft, are not counted, and are
	// refused as an empty message.
	const trimmedLength = message.trim().length;

	const handleSubmit = async () => {
    if (submitting.current) return;
    if (trimmedLength === 0 && message !== "") flushSync(() => setMessage(""));
    if (!validation.validate()) return;
    submitting.current = true; setError("");
		try {
			await submit.mutateAsync({
				category,
				message: message.trim(),
			});
			guideDid("support-sent");
			toast.success(t("support.toastDelivered", "Your message was sent"));
			setMessage("");
			onOpenChange(false);
		} catch (err) {
			const fallback = t(
				"support.toastError",
				"Could not send your message. Please try again.",
			);
			if (!validation.server(err, { message: "support-message", category: "support-category" })) {
				const reason = extractErrorMessage(err, fallback);
				setError(reason); toast.error(reason);
			}
		}
    finally { submitting.current = false; }
	};

	const canSubmit = !submit.isPending;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent hasUnsavedChanges={trimmedLength > 0 || category !== initialCategory}>
				{/* The form spaces its parts like the dialog itself (the badge stood against the description). */}
				<form ref={validation.formRef} noValidate className="grid gap-4" onSubmit={event => { event.preventDefault(); void handleSubmit(); }}>
				<DialogHeader>
					<DialogTitle>{t("support.dialogTitle", "Contact support")}</DialogTitle>
					<DialogDescription>
						{t("support.dialogDescription", "Send a message to the people who run this site.")}
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-5">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <FormErrorSummary issues={validation.issues} shown={validation.shown} />
					<FormField className="form-field">
						<Label htmlFor="support-category">
							{t("support.categoryLabel", "Category")}
						</Label>
						<Select
							value={category}
							onValueChange={(value) => setCategory(value as SupportCategory)}
						>
							<SelectTrigger id="support-category">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{CATEGORIES.map((c) => (
									<SelectItem key={c} value={c}>
										{t(`support.category.${c}`, CATEGORY_DEFAULTS[c])}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>

					<FormField className="form-field">
						<Label htmlFor="support-message">
							{t("support.messageLabel", "Message")}
						</Label>
						<Textarea
							id="support-message" required {...validation.field("support-message", "support-message-limit support-context")}
							value={message}
							onChange={(e) => setMessage(e.target.value)}
							maxLength={5000}
							rows={6}
							placeholder={t(`support.placeholder.${category}`)}
						/>
            <p id="support-message-limit" className="text-xs text-muted-foreground tabular-nums">{new Intl.NumberFormat(formattingLocale(i18n.language)).format(trimmedLength)} / {new Intl.NumberFormat(formattingLocale(i18n.language)).format(5000)}</p>
						<p id="support-context" className="text-sm text-muted-foreground">{t("support.contextDisclosure", "Your account email is included with your category and message.")}</p>
					</FormField>

				</div>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						data-dialog-discard onClick={() => onOpenChange(false)}
						className="h-[44px] min-w-11"
					>
						{t("actions.cancel", "Cancel")}
					</Button>
					<Button
						type="submit"
						disabled={!canSubmit}
						className="h-[44px] min-w-11"
					>
						{submit.isPending ? (
							<>
								<Loader2 className="h-4 w-4 me-2 animate-spin" />
								{t("support.sending", "Sending…")}
							</>
						) : (
							<>
								<LifeBuoy className="h-4 w-4 me-2" />
								{t("support.send", "Send message")}
							</>
						)}
					</Button>
				</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
