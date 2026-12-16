/**
 * A copy-ready block of code: left to right in every language, mono, scrolls sideways on its own, with a Copy
 * button that says whether the copy worked. `CopyButton` is the same button for a one-line value (the base URL,
 * the Authorization header).
 *
 * @module components/api-docs/code-block
 */

import { Check, Copy } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";

/** Copies `value`; `label` names what is copied (each button's accessible name is unique on the page). */
export function CopyButton({ value, label }: { value: string; label: string }) {
	const { t } = useTranslation("common");
	const [result, setResult] = useState<"copied" | "failed" | null>(null);
	const copy = () =>
		navigator.clipboard.writeText(value).then(
			() => setResult("copied"),
			() => setResult("failed"),
		);
	return (
		<span className="inline-flex flex-wrap items-center gap-2">
			<Button type="button" variant="outline" className="min-h-11" aria-label={`${t("copyValue.copy")}: ${label}`} onClick={() => void copy()} data-copy-button>
				{result === "copied" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
				{t(result === "copied" ? "copyValue.copied" : "copyValue.copy")}
			</Button>
			<span role="status" className="text-sm text-muted-foreground">{result === "failed" ? t("copyValue.failed") : ""}</span>
		</span>
	);
}

/** `label` is the visible caption; `name` (default: the caption) names the block and its Copy button. */
export function CodeBlock({ code, label, name = label }: { code: string; label: string; name?: string }) {
	const id = useId();
	return (
		<figure className="flex min-w-0 flex-col gap-2" data-code-block>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<figcaption id={id} className="text-sm font-medium">{label}</figcaption>
				<CopyButton value={code} label={name} />
			</div>
			<pre dir="ltr" tabIndex={0} {...(name === label ? { "aria-labelledby": id } : { "aria-label": name })} className="data max-w-full overflow-x-auto rounded-md border bg-muted p-3 text-start text-sm leading-6 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
				<code>{code}</code>
			</pre>
		</figure>
	);
}
