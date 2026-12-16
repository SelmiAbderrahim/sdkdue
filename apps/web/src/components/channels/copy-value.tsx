import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A value to copy; a secret stays masked until revealed. */
export function CopyValue({ value, label, secret = false }: { value: string; label: string; secret?: boolean }) {
	const { t } = useTranslation("common");
	const id = useId();
	const [visible, setVisible] = useState(false);
	const [message, setMessage] = useState("");
	const copy = () =>
		navigator.clipboard.writeText(value).then(
			() => setMessage(t("copyValue.copied")),
			() => setMessage(t("copyValue.failed")),
		);

	return (
		<FormField>
			<Label htmlFor={id}>{label}</Label>
			<Input id={id} type={secret && !visible ? "password" : "text"} value={value} readOnly autoComplete="off" spellCheck={false} dir="ltr" className="font-mono" />
			<div className="flex flex-wrap gap-2">
				{secret && (
					<Button type="button" variant="outline" className="min-h-11" aria-pressed={visible} onClick={() => setVisible((shown) => !shown)}>
						{t(visible ? "copyValue.hide" : "copyValue.show")}
					</Button>
				)}
				<Button type="button" variant="outline" className="min-h-11" aria-label={`${t("copyValue.copy")}: ${label}`} onClick={() => void copy()}>
					{t("copyValue.copy")}
				</Button>
			</div>
			<span role="status" className="text-sm text-muted-foreground">{message}</span>
		</FormField>
	);
}
