/**
 * Add or rename a developer account: its name and, optionally, the Play developer ID it stands for. One dialog for
 * both, with the shared draft guard and validation summary; a duplicate name comes back from the server on the field.
 *
 * @module components/settings/developer-account-dialog
 */

import { isPlayDeveloperId, LABEL_MAX, PLAY_DEVELOPER_ID_MAX } from "@sdkdue/db/listing-constants";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormErrorSummary, useFormValidation } from "@/components/ui/form-validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { useCreateDeveloperAccount, useUpdateDeveloperAccount } from "@/hooks/portfolio/usePortfolio";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { toast } from "@/lib/toast";
import type { DeveloperAccount } from "@/types/portfolio";

const LABEL_FIELD = "developer-account-label";
const PLAY_ID_FIELD = "developer-account-play-id";

interface DeveloperAccountDialogProps {
	/** `null` adds a new account; an account is renamed. */
	account: DeveloperAccount | null;
	onClose: () => void;
}

export function DeveloperAccountDialog({ account, onClose }: DeveloperAccountDialogProps) {
	const { t } = useTranslation("settings");
	const create = useCreateDeveloperAccount();
	const update = useUpdateDeveloperAccount();
	const saving = useRef(false);
	const initial = { label: account?.label ?? "", playDeveloperId: account?.playDeveloperId ?? "" };
	const [label, setLabel] = useState(initial.label);
	const [playDeveloperId, setPlayDeveloperId] = useState(initial.playDeveloperId);
	const values = { label: label.trim(), playDeveloperId: playDeveloperId.trim() };
	// Digits only, bounded, checked by the server's own test. A stored ID that does not match stays visible and
	// is refused until it is corrected or emptied, also when only the name changed.
	const playIdValid = isPlayDeveloperId(values.playDeveloperId);
	const playIdMessage = t("developerAccounts.form.playIdInvalid", { max: PLAY_DEVELOPER_ID_MAX });

	const draft = useDraftComparison(values, initial);
	const validation = useFormValidation(() => (playIdValid ? [] : [{ id: PLAY_ID_FIELD, message: playIdMessage }]));
	const pending = create.isPending || update.isPending;

	// A stored ID that breaks the rule is stated on open, through the form's one validation
	// pattern (Save stays disabled while the form is pristine, so a submit would never have said it).
	const storedInvalid = useRef(!isPlayDeveloperId(initial.playDeveloperId.trim()));
	useEffect(() => {
		if (storedInvalid.current) validation.show([{ id: PLAY_ID_FIELD, message: playIdMessage }]);
		// Once, on open: the ref holds the stored value's verdict.
	}, []);

	const submit = async () => {
		if (saving.current || !validation.validate()) return;
		saving.current = true;
		try {
			if (account) {
				await update.mutateAsync({ developerAccountId: account.developerAccountId, label: values.label, playDeveloperId: values.playDeveloperId || null });
				toast.success(t("developerAccounts.saved"));
			} else {
				await create.mutateAsync({ label: values.label, playDeveloperId: values.playDeveloperId || null });
				toast.success(t("developerAccounts.created"));
			}
			draft.accept();
			onClose();
		} catch (error) {
			if (!validation.server(error, { label: LABEL_FIELD, playDeveloperId: PLAY_ID_FIELD })) {
				// A duplicate name is a CONFLICT with its own sentence: show it on the name field.
				const code = (error as { data?: { code?: unknown } } | null)?.data?.code;
				if (code === "CONFLICT") validation.show([{ id: LABEL_FIELD, message: extractErrorMessage(error, t("developerAccounts.saveError")) }]);
				else toast.error(extractErrorMessage(error, t("developerAccounts.saveError")));
			}
		} finally {
			saving.current = false;
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent hasUnsavedChanges={draft.dirty} className="sm:max-w-[var(--dialog-simple)]">
				<DialogHeader>
					<DialogTitle>{t(account ? "developerAccounts.form.editTitle" : "developerAccounts.form.addTitle")}</DialogTitle>
					<DialogDescription>{t("developerAccounts.form.description")}</DialogDescription>
				</DialogHeader>
				<form
					id="developer-account-form"
					ref={validation.formRef}
					{...draft.formProps}
					noValidate
					className="grid gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}
				>
					<FormErrorSummary issues={validation.issues} shown={validation.shown} />
					<FormField>
						<Label htmlFor={LABEL_FIELD}>{t("developerAccounts.form.label")}</Label>
						<Input id={LABEL_FIELD} required maxLength={LABEL_MAX} autoComplete="off" value={label} onChange={(event) => setLabel(event.target.value)} {...validation.field(LABEL_FIELD)} />
					</FormField>
					<FormField>
						<Label htmlFor={PLAY_ID_FIELD} optional>{t("developerAccounts.form.playId")}</Label>
						<Input id={PLAY_ID_FIELD} dir="ltr" inputMode="numeric" autoComplete="off" className="data" value={playDeveloperId} onChange={(event) => setPlayDeveloperId(event.target.value)} {...validation.field(PLAY_ID_FIELD, `${PLAY_ID_FIELD}-help`)} />
						<p id={`${PLAY_ID_FIELD}-help`} className="text-sm text-muted-foreground">{t("developerAccounts.form.playIdHint", { max: PLAY_DEVELOPER_ID_MAX })}</p>
					</FormField>
				</form>
				<DialogFooter>
					<Button type="button" variant="outline" className="min-h-11" data-dialog-discard onClick={onClose}>
						{t("common:actions.cancel")}
					</Button>
					<Button type="submit" form="developer-account-form" className="min-h-11" disabled={pending || (account !== null && !draft.dirty)}>
						{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
						{pending ? t("developerAccounts.form.saving") : t(account ? "developerAccounts.form.save" : "developerAccounts.form.create")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
