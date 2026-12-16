// Delete account (Preferences): the person confirms with their password; the server deletes the account and everything
// it owns (`engagement.deleteAccount`). Afterwards the browser forgets the session's local records and opens the home
// page. A wrong password is refused with the server's sentence.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { trpcMutation } from "@/lib/api/trpc";
import { extractErrorMessage, extractFieldErrors } from "@/lib/api/extractErrorMessage";
import { clearGuideStorage } from "@/lib/guide/launcher-storage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormFooter } from "@/components/ui/form-footer";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";

export function AccountDeleteSection() {
	const { t } = useTranslation("common");
	const [open, setOpen] = useState(false);
	return (
		<section aria-labelledby="preferences-danger" className="grid gap-2 border-t border-destructive/50 pt-4" data-danger-zone>
			<h3 id="preferences-danger" className="text-sm font-semibold text-destructive">{t("preferences.dangerZone")}</h3>
			<h4 id="preferences-delete" className="text-sm font-medium">{t("preferences.deleteAccount.heading")}</h4>
			<p className="text-sm text-muted-foreground">{t("preferences.deleteAccount.hint")}</p>
			<Button type="button" variant="outline" className="min-h-11 w-full text-destructive sm:w-auto sm:justify-self-start" onClick={() => setOpen(true)}>
				<Trash2 aria-hidden="true" />
				{t("preferences.deleteAccount.open")}
			</Button>
			<AccountDeleteDialog open={open} onOpenChange={setOpen} />
		</section>
	);
}

function AccountDeleteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	const { t } = useTranslation("common");
	const client = useQueryClient();
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [fieldError, setFieldError] = useState<string | null>(null);
	const [formError, setFormError] = useState<string | null>(null);

	const close = (next: boolean) => {
		if (busy) return;
		if (!next) { setPassword(""); setFieldError(null); setFormError(null); }
		onOpenChange(next);
	};
	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (busy) return;
		if (!password) { setFieldError(t("preferences.deleteAccount.passwordRequired")); return; }
		setBusy(true); setFieldError(null); setFormError(null);
		try {
			await trpcMutation("engagement", "deleteAccount", { password });
			clearGuideStorage();
			client.clear();
			window.location.assign("/");
		} catch (error) {
			const fields = extractFieldErrors(error, ["password"] as const);
			if (fields.password) setFieldError(fields.password);
			else setFormError(extractErrorMessage(error, t("preferences.deleteAccount.failed")));
			setBusy(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={close}>
			<DialogContent className="sm:max-w-[var(--dialog-simple)]">
				<DialogHeader>
					<DialogTitle>{t("preferences.deleteAccount.title")}</DialogTitle>
					<DialogDescription>{t("preferences.deleteAccount.description")}</DialogDescription>
				</DialogHeader>
				<form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
					<FormField className="form-field">
						<Label htmlFor="delete-account-password">{t("preferences.deleteAccount.password")}</Label>
						<PasswordInput
							id="delete-account-password"
							autoComplete="current-password"
							value={password}
							onChange={(event) => { setPassword(event.target.value); setFieldError(null); }}
							aria-invalid={fieldError ? true : undefined}
							aria-describedby={fieldError ? "delete-account-password-error" : undefined}
							disabled={busy}
						/>
						{fieldError && <p id="delete-account-password-error" className="text-sm text-destructive">{fieldError}</p>}
					</FormField>
					{formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
					<FormFooter>
						<Button type="button" variant="outline" disabled={busy} onClick={() => close(false)}>{t("actions.cancel")}</Button>
						<Button type="submit" variant="destructive" disabled={busy}>
							{busy && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
							{t("preferences.deleteAccount.confirm")}
						</Button>
					</FormFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
