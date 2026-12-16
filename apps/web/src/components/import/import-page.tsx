/**
 * `/dashboard/import`: add or update many listings from one CSV file. Download the template, choose a file or paste
 * its text, preview (nothing is written), apply, and read the result. Every step keeps its state on the page; the
 * preview carries a signed token that expires, and applying refuses a portfolio that changed since the preview.
 *
 * @module components/import/import-page
 */

import { CSV_MAX_BYTES, CSV_MAX_ROWS } from "@sdkdue/db/listing-constants";
import { Link } from "@tanstack/react-router";
import { Download, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { HelpLink } from "@/components/help/help-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { FormErrorSummary, useFormValidation } from "@/components/ui/form-validation";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApplyImport, useImportTemplate, useListings, usePreviewImport } from "@/hooks/portfolio/usePortfolio";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { formatDate } from "@/lib/date-format";
import { formatNumber } from "@/lib/number-format";
import { toast } from "@/lib/toast";
import type { ImportApplied, ImportPreview } from "@/types/portfolio";

import { ImportCountTiles, ImportRowsTable } from "./import-preview";

const CSV_FIELD = "import-csv";
const byteLength = (text: string) => new TextEncoder().encode(text).length;
/** `FileReader` rather than `Blob.text()`: older engines (and the test DOM) lack the latter. */
const readText = (file: File) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
		reader.onerror = () => reject(reader.error);
		reader.readAsText(file);
	});
const errorCode = (error: unknown) => (error as { data?: { code?: unknown } } | null)?.data?.code;

/** Save text as a file through a temporary object URL. */
function downloadText(fileName: string, content: string) {
	const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	document.body.append(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

/** The time a preview expires, re-rendered once at that moment. */
function useExpired(expiresAt: string | undefined): boolean {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!expiresAt) return;
		setNow(Date.now());
		const wait = Date.parse(expiresAt) - Date.now();
		if (!(wait > 0)) return;
		const timer = window.setTimeout(() => setNow(Date.now()), Math.min(wait + 250, 2_147_483_647));
		return () => window.clearTimeout(timer);
	}, [expiresAt]);
	return expiresAt !== undefined && Date.parse(expiresAt) <= now;
}

export function ImportPage() {
	const { t, i18n } = useTranslation("imports");
	useDocumentTitle(t("page.title"));
	const timezone = useAccountTimezone();
	const locale = i18n.language;

	const template = useImportTemplate({ enabled: false });
	const usage = useListings({ limit: 1 }).data?.usage;
	const previewMutation = usePreviewImport();
	const applyMutation = useApplyImport();
	const validation = useFormValidation();

	const [csv, setCsv] = useState("");
	const [fileName, setFileName] = useState<string | null>(null);
	const [fileError, setFileError] = useState<string | null>(null);
	const [previewError, setPreviewError] = useState<string | null>(null);
	/** The preview and the exact text it was made from: applying sends that text with its token. */
	const [preview, setPreview] = useState<{ result: ImportPreview; csv: string } | null>(null);
	const [conflict, setConflict] = useState(false);
	const [applyError, setApplyError] = useState<string | null>(null);
	const [applied, setApplied] = useState<ImportApplied | null>(null);

	const previewHeading = useRef<HTMLHeadingElement>(null);
	const resultHeading = useRef<HTMLHeadingElement>(null);
	const previewErrorHeading = useRef<HTMLHeadingElement>(null);
	const applyErrorBox = useRef<HTMLDivElement>(null);
	/** "Nothing to preview" belongs to the file and paste group together, never to one of its fields. */
	const [sourceMissing, setSourceMissing] = useState(false);
	const sourceGroup = useRef<HTMLDivElement>(null);
	const focusNext = useRef<"preview" | "result" | "previewError" | "applyError" | null>(null);
	const expired = useExpired(preview?.result.expiresAt);

	useEffect(() => {
		const targets = { preview: previewHeading, result: resultHeading, previewError: previewErrorHeading, applyError: applyErrorBox };
		const target = focusNext.current ? targets[focusNext.current].current : null;
		if (!target) return;
		focusNext.current = null;
		// A failure lands where it can be read: the least scroll that shows it, then the focus.
		target.scrollIntoView?.({ block: "nearest" });
		target.focus({ preventScroll: true });
	}, [preview, applied, previewError, applyError, conflict]);

	const maxSize = formatNumber(CSV_MAX_BYTES / 1_000_000, locale) ?? "";
	const maxRows = formatNumber(CSV_MAX_ROWS, locale) ?? "";

	const downloadTemplate = async () => {
		const { data, error } = await template.refetch();
		if (data) downloadText(data.fileName, data.content);
		else toast.error(extractErrorMessage(error, t("template.error")));
	};

	const chooseFile = async (file: File | undefined) => {
		if (!file) return;
		setFileError(null);
		if (!/\.csv$/i.test(file.name)) return setFileError(t("file.notCsv"));
		if (file.size > CSV_MAX_BYTES) return setFileError(t("file.tooLarge", { size: maxSize }));
		try {
			const text = await readText(file);
			setCsv(text);
			setFileName(file.name);
			setSourceMissing(false);
			validation.clear(CSV_FIELD);
		} catch {
			setFileError(t("file.readError"));
		}
	};

	const runPreview = async () => {
		if (!csv.trim()) {
			validation.clear(CSV_FIELD);
			setSourceMissing(true);
			sourceGroup.current?.focus();
			return;
		}
		const issues = byteLength(csv) > CSV_MAX_BYTES ? [{ id: CSV_FIELD, message: t("file.tooLarge", { size: maxSize }) }] : [];
		if (!validation.validate(issues) || previewMutation.isPending) return;
		const text = csv;
		setPreviewError(null);
		setConflict(false);
		setApplyError(null);
		setApplied(null);
		try {
			const result = await previewMutation.mutateAsync(text);
			guideDid("import-previewed");
			focusNext.current = "preview";
			setPreview({ result, csv: text });
		} catch (error) {
			setPreview(null);
			focusNext.current = "previewError";
			setPreviewError(extractErrorMessage(error, t("preview.error")));
		}
	};

	const runApply = async () => {
		if (!preview || applyMutation.isPending) return;
		setConflict(false);
		setApplyError(null);
		try {
			const result = await applyMutation.mutateAsync({ csv: preview.csv, token: preview.result.token });
			guideDid("import-applied");
			focusNext.current = "result";
			setApplied(result);
			setPreview(null);
		} catch (error) {
			const code = errorCode(error);
			if (code === "CONFLICT") {
				focusNext.current = "applyError";
				setConflict(true);
			} else if (code === "BAD_REQUEST") {
				focusNext.current = "applyError";
				setApplyError(extractErrorMessage(error, t("apply.error")));
			}
			else toast.error(extractErrorMessage(error, t("apply.error")));
		}
	};

	const startOver = () => {
		setCsv("");
		setFileName(null);
		setFileError(null);
		setPreviewError(null);
		setPreview(null);
		setConflict(false);
		setApplyError(null);
		setApplied(null);
		validation.clear();
	};

	const result = preview?.result;
	const stale = preview !== null && preview.csv !== csv;
	const errorLines = result?.rows.filter((row) => row.action === "error").map((row) => row.line) ?? [];
	/** Rows that would create or update a listing; error rows are skipped by the server and never block on their own. */
	const writes = result === undefined ? 0 : result.counts.create + result.counts.update;
	/** Rows the server refused only because the account's listing limit is reached (typed by the server). */
	const overLimitLines = result?.rows.filter((row) => row.action === "over_limit").map((row) => row.line) ?? [];
	const limitHit = overLimitLines.length > 0;
	// Rows past the limit are skipped like other error rows: the rows that fit can still be applied.
	const canApply = result !== undefined && !stale && !expired && !conflict && !applyError && writes > 0;
	const previewAgain = (
		<Button type="button" variant="outline" className="min-h-11" disabled={previewMutation.isPending} onClick={() => void runPreview()}>
			{previewMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
			{t("preview.again")}
		</Button>
	);

	return (
		<div className="app-page flex flex-col gap-8">
			<header className="flex flex-col gap-2">
				<h1 className="app-title">{t("page.title")}</h1>
				<p className="text-sm text-muted-foreground">{t("page.description")}</p>
				<div>
					<HelpLink topic="csv" />
				</div>
			</header>

			{applied ? (
				<section aria-labelledby="import-result" className="flex flex-col gap-4" {...guideTarget("import.result")}>
					<h2 id="import-result" ref={resultHeading} tabIndex={-1} className="text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
						{t("result.heading")}
					</h2>
					{/* Live roles: the result and anything that blocks the import need attention (alert);
					    progress and the list of rows to skip are neutral (status). */}
					<p role="alert" className="text-sm">{t("result.body")}</p>
					<ImportCountTiles counts={applied.counts} label={t("result.heading")} applied />
					{applied.newDeveloperAccounts.length > 0 && (
						<div className="flex flex-col gap-1 text-sm">
							<p>{t("result.accounts", { count: applied.newDeveloperAccounts.length })}</p>
							<ul className="flex flex-wrap gap-2">
								{applied.newDeveloperAccounts.map((label) => (
									<li key={label} className="rounded-chip border px-2 py-1"><bdi>{label}</bdi></li>
								))}
							</ul>
						</div>
					)}
					<div className="flex flex-col gap-3 sm:flex-row">
						<Button asChild className="min-h-11">
							<Link to="/dashboard">{t("result.open")}</Link>
						</Button>
						<Button type="button" variant="outline" className="min-h-11" onClick={startOver}>{t("result.again")}</Button>
					</div>
				</section>
			) : (
				<>
					<section aria-labelledby="import-template" className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground" {...guideTarget("import.template")}>
						<h2 id="import-template" className="text-base font-semibold">{t("template.heading")}</h2>
						<p className="text-sm text-muted-foreground">{t("template.body")}</p>
						<div>
							<Button type="button" variant="outline" className="min-h-11" disabled={template.isFetching} onClick={() => void downloadTemplate()}>
								{template.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
								{t("template.download")}
							</Button>
						</div>
					</section>

					<section aria-labelledby="import-file" className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground">
						<h2 id="import-file" className="text-base font-semibold">{t("file.heading")}</h2>
						<p id="import-limits" className="text-sm text-muted-foreground">{t("file.limits", { size: maxSize, rows: maxRows })}</p>
						<form
							ref={validation.formRef}
							noValidate
							className="flex flex-col gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								void runPreview();
							}}
						>
							<FormErrorSummary issues={validation.issues} shown={validation.shown} />
							<div
								ref={sourceGroup}
								role="group"
								tabIndex={-1}
								aria-labelledby="import-file"
								aria-describedby={sourceMissing ? "import-source-error import-limits" : "import-limits"}
								className="flex flex-col gap-4 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								data-import-source
							>
							{sourceMissing && <p id="import-source-error" role="alert" className="text-sm text-destructive">{t("file.required")}</p>}
							{/* The guide's "Add your file" step lights the file button and the text box together, so its card never
							    stands on "Choose a CSV file". */}
							<div className="flex flex-col gap-4" {...guideTarget("import.csv")}>
							<div className="flex flex-col gap-2">
								<FileDropzone
									id="import-file-input"
									accept=".csv,text/csv"
									label={t("file.upload")}
									hint={t("file.drop")}
									describedBy={fileError ? "import-file-error" : "import-limits"}
									onFile={(file) => void chooseFile(file)}
								>
									{fileName && (
										<p className="min-w-0 break-all text-sm" data-file-name>
											{t("file.chosen", { name: fileName })}
										</p>
									)}
								</FileDropzone>
								{fileError && (
									<p id="import-file-error" role="alert" className="text-sm text-destructive">{fileError}</p>
								)}
							</div>
							<div className="form-field">
								<Label htmlFor={CSV_FIELD}>{t("file.pasteLabel")}</Label>
								<Textarea
									id={CSV_FIELD}
									dir="ltr"
									spellCheck={false}
									autoComplete="off"
									rows={8}
									className="data text-start text-xs"
									value={csv}
									onChange={(event) => {
										setCsv(event.target.value);
										setFileName(null);
										if (event.target.value.trim()) setSourceMissing(false);
									}}
									{...validation.field(CSV_FIELD, "import-limits")}
								/>
							</div>
							</div>
							</div>
							<div>
								<Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={previewMutation.isPending} {...guideTarget("import.preview")}>
									{previewMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
									{previewMutation.isPending ? t("preview.running") : t("preview.action")}
								</Button>
							</div>
						</form>
						{previewError && (
							<Alert variant="destructive" role="alert">
								<TriangleAlert className="h-4 w-4" aria-hidden="true" />
								<AlertTitle ref={previewErrorHeading} tabIndex={-1} className="outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("preview.errorTitle")}</AlertTitle>
								<AlertDescription>{previewError}</AlertDescription>
							</Alert>
						)}
					</section>

					{result && (
						<section aria-labelledby="import-preview" className="flex flex-col gap-4" data-import-preview>
							<div className="flex flex-col gap-4" {...guideTarget("import.review")}>
								<div className="flex flex-col gap-1">
									<h2 id="import-preview" ref={previewHeading} tabIndex={-1} className="text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
										{t("preview.heading")}
									</h2>
									<p className="text-sm text-muted-foreground">{t("preview.description")}</p>
								</div>
								<ImportCountTiles counts={result.counts} label={t("preview.heading")} />
							</div>

							{result.newDeveloperAccounts.length > 0 && (
								<div className="flex flex-col gap-1 text-sm">
									<p>{t("preview.accounts", { count: result.newDeveloperAccounts.length })}</p>
									<ul className="flex flex-wrap gap-2">
										{result.newDeveloperAccounts.map((label) => (
											<li key={label} className="rounded-chip border px-2 py-1"><bdi>{label}</bdi></li>
										))}
									</ul>
								</div>
							)}

							{limitHit && (
								<div data-import-limit>
									<Alert role="alert">
										<TriangleAlert className="h-4 w-4" aria-hidden="true" />
										<AlertTitle>{t("limit.title")}</AlertTitle>
										<AlertDescription className="flex flex-col gap-1">
											{usage && <span>{t("limit.body", { count: usage.active + usage.archived, limit: formatNumber(usage.limit, locale) ?? "", active: formatNumber(usage.active + usage.archived, locale) ?? "" })}</span>}
											<span>
												{t("limit.rows", { count: overLimitLines.length, rows: formatNumber(overLimitLines.length, locale) ?? "" })}{" "}
												<bdi dir="ltr" className="data">{overLimitLines.join(", ")}</bdi>
											</span>
										</AlertDescription>
									</Alert>
								</div>
							)}

							<ImportRowsTable rows={result.rows} names={result.names} />

							<div className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground" data-import-apply>
								{stale ? (
									<p role="alert" className="text-sm">{t("preview.stale")}</p>
								) : expired ? (
									<p role="alert" className="text-sm">{t("preview.expired", { time: formatDate(result.expiresAt, locale, timezone, { timeStyle: "short" }) })}</p>
								) : conflict ? (
									<div ref={applyErrorBox} tabIndex={-1} role="alert" className="flex flex-col gap-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" data-import-apply-error>
										<p className="font-semibold">{t("apply.conflictTitle")}</p>
										<p>{t("apply.conflict")}</p>
									</div>
								) : applyError ? (
									<div ref={applyErrorBox} tabIndex={-1} role="alert" className="text-sm text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring" data-import-apply-error>{applyError}</div>
								) : writes === 0 ? (
									<p role="alert" className="text-sm">{errorLines.length > 0 ? t("blocked.onlyErrors", { count: errorLines.length }) : overLimitLines.length > 0 ? t("blocked.overLimit", { count: overLimitLines.length }) : t("blocked.nothing")}</p>
								) : (
									<div className="flex flex-col gap-1 text-sm">
										{(errorLines.length > 0 || overLimitLines.length > 0) && (
											<div id="import-skipped" role="status" className="flex flex-col gap-1" data-import-skipped>
												{errorLines.length > 0 && (
													<>
														<p className="font-semibold">{t("partial.skipped", { count: errorLines.length })}</p>
														<p>
															{t("blocked.lines")}{" "}
															<bdi dir="ltr" className="data">{errorLines.join(", ")}</bdi>
														</p>
													</>
												)}
												{/* Rows over the limit are skipped too, and said apart from the rows with errors. */}
												{overLimitLines.length > 0 && (
													<p data-import-skipped-limit>
														{t("partial.overLimit", { count: overLimitLines.length })}{" "}
														<bdi dir="ltr" className="data">{overLimitLines.join(", ")}</bdi>
													</p>
												)}
											</div>
										)}
										<p className="text-muted-foreground">{t("preview.validUntil", { time: formatDate(result.expiresAt, locale, timezone, { timeStyle: "short" }) })}</p>
									</div>
								)}
								<div className="flex flex-col gap-3 sm:flex-row">
									{canApply && (
										<Button type="button" className="min-h-11" aria-describedby={errorLines.length > 0 || overLimitLines.length > 0 ? "import-skipped" : undefined} disabled={applyMutation.isPending} onClick={() => void runApply()} {...guideTarget("import.apply")}>
											{applyMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
											{applyMutation.isPending ? t("apply.running") : t("apply.action", { count: writes })}
										</Button>
									)}
									{previewAgain}
								</div>
							</div>
						</section>
					)}
				</>
			)}
		</div>
	);
}
