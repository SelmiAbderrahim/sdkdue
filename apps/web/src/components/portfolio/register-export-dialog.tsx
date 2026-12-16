/**
 * "Export register": the exception register as CSV or PDF, built on the server from
 * the same rows as `GET /api/v1/register`. The filters come from the current portfolio view (client, developer
 * account, form factor, statuses); search and owner do not narrow the register and are named as such.
 *
 * @module components/portfolio/register-export-dialog
 */

import { REGISTER_PREPARED_FOR_MAX, type DeadlineStatus } from "@sdkdue/db/listing-constants";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useExportRegister } from "@/hooks/portfolio/usePortfolio";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { DeveloperAccount, RegisterExportInput, RegisterFile } from "@/types/portfolio";

import type { PortfolioSearch } from "./portfolio-search";

type Format = "csv" | "pdf";

/** The register input for a portfolio view. A compliant-only view has no exception to list: it exports all. */
export function registerInputFor(search: PortfolioSearch): RegisterExportInput {
	const statuses = (search.status ?? []).filter((status): status is DeadlineStatus => status !== "compliant");
	return {
		...(statuses.length ? { statuses } : {}),
		...(search.formFactor ? { formFactor: search.formFactor } : {}),
		...(search.client ? { client: search.client } : {}),
		...(search.account ? { developerAccountId: search.account } : {}),
	};
}

/** Save a server-built file through a temporary object URL. */
export function downloadRegisterFile(file: RegisterFile): void {
	const bytes = file.encoding === "base64" ? Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0)) : file.content;
	const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = file.filename;
	anchor.rel = "noopener";
	document.body.append(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

interface RegisterExportDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	search: PortfolioSearch;
	accounts: readonly DeveloperAccount[];
	/** Listings in this view the register would list; 0 = the file holds no rows. Undefined when unknown. */
	exceptions?: number;
}

function FormatOption({ value, selected, onSelect }: { value: Format; selected: boolean; onSelect: () => void }) {
	const { t } = useTranslation("portfolio");
	const Icon = value === "csv" ? FileSpreadsheet : FileText;
	return (
		<label
			className={cn(
				"flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors duration-150 hover:bg-muted/50",
				selected && "border-primary ring-1 ring-primary",
			)}
		>
			<input type="radio" name="register-format" value={value} checked={selected} onChange={onSelect} className="mt-1 size-4 accent-primary" />
			<Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="text-sm font-medium">{t(`register.format.${value}`)}</span>
				<span className="text-sm text-muted-foreground">{t(`register.format.${value}Help`)}</span>
			</span>
		</label>
	);
}

export function RegisterExportDialog({ open, onOpenChange, search, accounts, exceptions }: RegisterExportDialogProps) {
	const { t } = useTranslation("portfolio");
	const exporter = useExportRegister();
	const [format, setFormat] = useState<Format>("csv");
	const [preparedFor, setPreparedFor] = useState("");

	const { reset } = exporter;
	useEffect(() => {
		if (!open) {
			setFormat("csv");
			setPreparedFor("");
			reset();
		}
	}, [open, reset]);

	const input = registerInputFor(search);
	const account = search.account ? accounts.find((item) => item.developerAccountId === search.account) : undefined;
	const applied = [
		...(input.client ? [t("register.filterClient", { value: input.client })] : []),
		...(search.account ? [t("register.filterAccount", { value: account?.label ?? "—" })] : []),
		...(input.formFactor ? [t("register.filterFormFactor", { value: t(`common:formFactor.${input.formFactor}`) })] : []),
		...(input.statuses?.length ? [t("register.filterStatus", { value: input.statuses.map((status) => t(`common:deadlineStatus.${status}`)).join(", ") })] : []),
	];
	const ignored = Boolean(search.q || search.owner || search.archived);

	const submit = async () => {
		const trimmed = preparedFor.trim();
		try {
			const file = await exporter.mutateAsync({ format, input: { ...input, ...(trimmed ? { preparedFor: trimmed } : {}) } });
			downloadRegisterFile(file);
			guideDid("register-exported");
			toast.success(t("register.done", { rows: file.rows }));
			onOpenChange(false);
		} catch (error) {
			toast.error(extractErrorMessage(error, t("register.error")));
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-[560px]">
				<DialogHeader>
					<DialogTitle>{t("register.title")}</DialogTitle>
					<DialogDescription>{t("register.description")}</DialogDescription>
				</DialogHeader>
				{/* Nothing here is a draft worth keeping: closing never asks to discard. */}
				<form
					id="register-export-form"
					data-draft-dirty="false"
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}
				>
					<fieldset className="flex flex-col gap-2" {...guideTarget("register.format")}>
						<legend className="mb-2 text-sm font-medium">{t("register.format.label")}</legend>
						<FormatOption value="csv" selected={format === "csv"} onSelect={() => setFormat("csv")} />
						<FormatOption value="pdf" selected={format === "pdf"} onSelect={() => setFormat("pdf")} />
					</fieldset>
					<div className="form-field" {...guideTarget("register.prepared-for")}>
						<Label htmlFor="register-prepared-for">{t("register.preparedFor")}</Label>
						<Input
							id="register-prepared-for"
							value={preparedFor}
							maxLength={REGISTER_PREPARED_FOR_MAX}
							placeholder={t("register.preparedForPlaceholder")}
							onChange={(event) => setPreparedFor(event.target.value)}
							aria-describedby="register-prepared-for-help"
						/>
						<p id="register-prepared-for-help" className="text-sm text-muted-foreground">{t("register.preparedForHelp")}</p>
					</div>
					<div className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3 text-sm" {...guideTarget("register.filters")}>
						<p className="font-medium">{t("register.filtersLabel")}</p>
						{applied.length ? (
							<ul className="list-disc ps-5">
								{applied.map((line) => <li key={line}><bdi>{line}</bdi></li>)}
							</ul>
						) : (
							<p className="text-muted-foreground">{t("register.noFilters")}</p>
						)}
						{ignored && <p className="text-muted-foreground">{t("register.ignored")}</p>}
						{exceptions === 0 && <p role="status" data-register-empty>{t("register.noRows")}</p>}
					</div>
				</form>
				<DialogFooter>
					<Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>{t("common:actions.cancel")}</Button>
					<Button type="submit" form="register-export-form" className="min-h-11" disabled={exporter.isPending} {...guideTarget("register.submit")}>
						{exporter.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
						{t(exporter.isPending ? "register.exporting" : `register.export.${format}`)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
