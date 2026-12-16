/**
 * "Save these to a free account": asks the one thing a listing needs that the check did not (a package name per
 * checked app), keeps the apps in this tab's `sessionStorage` (`lib/public-rules/handoff`, never the URL), reports
 * goes to sign-up — or to the dashboard for a signed-in person, where
 * `DeadlineCheckImport` creates the listings.
 *
 * The session is read only once the panel is open (after first paint), so the prerendered page never depends on it.
 *
 * @module components/deadline-check/save-panel
 */

import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { PACKAGE_NAME_MAX } from "@sdkdue/db/listing-constants";

import { useAccountLinks } from "@/components/public/masthead";
import { isPackageName, saveHandoff } from "@/lib/public-rules/handoff";

import { handoffApps, type CheckedRow } from "./check-rows";
import { FIELD_CLASS } from "./fields";

type PackageIssue = "required" | "format" | "duplicate";

/** What is wrong with each checked row's package name, by row id. */
export function packageIssues(checked: readonly CheckedRow[]): Map<string, PackageIssue> {
	const issues = new Map<string, PackageIssue>();
	const seen = new Set<string>();
	for (const { row } of checked) {
		const value = row.packageName.trim();
		if (!value) issues.set(row.id, "required");
		else if (!isPackageName(value)) issues.set(row.id, "format");
		else if (seen.has(value)) issues.set(row.id, "duplicate");
		seen.add(value);
	}
	return issues;
}

export function defaultNavigate(href: string): void {
	window.location.assign(href);
}

function SaveForm({ checked, idPrefix, appTitle, onPackageChange, onCancel, navigate }: {
	checked: readonly CheckedRow[];
	idPrefix: string;
	appTitle: (item: CheckedRow) => string;
	onPackageChange: (rowId: string, value: string) => void;
	onCancel: () => void;
	navigate: (href: string) => void;
}) {
	const { t } = useTranslation("deadlineCheck");
	const { signedIn, dashboard } = useAccountLinks();
	const [submitted, setSubmitted] = useState(false);
	const [storageFailed, setStorageFailed] = useState(false);
	const issues = packageIssues(checked);
	const fieldId = (rowId: string) => `${idPrefix}-${rowId}-package`;

	const submit = (event: FormEvent) => {
		event.preventDefault();
		setSubmitted(true);
		const first = checked.find(({ row }) => issues.has(row.id));
		if (first) {
			document.getElementById(fieldId(first.row.id))?.focus();
			return;
		}
		const apps = handoffApps(checked);
		if (!saveHandoff(apps)) {
			setStorageFailed(true);
			return;
		}
		navigate(signedIn ? dashboard : "/signup");
	};

	return (
		<form noValidate onSubmit={submit} className="flex flex-col gap-4" data-save-form>
			<p className="text-sm text-muted-foreground">{t("save.packageIntro")}</p>
			{checked.map((item) => {
				const id = fieldId(item.row.id);
				const issue = submitted ? issues.get(item.row.id) : undefined;
				return (
					<div key={item.row.id} className="flex flex-col gap-1.5">
						<label htmlFor={id} className="text-sm font-medium">
							{t("save.packageName", { app: appTitle(item) })}
						</label>
						<input
							id={id}
							type="text"
							dir="ltr"
							autoComplete="off"
							autoCapitalize="off"
							spellCheck={false}
							maxLength={PACKAGE_NAME_MAX}
							value={item.row.packageName}
							onChange={(event) => onPackageChange(item.row.id, event.target.value)}
							aria-invalid={issue ? true : undefined}
							aria-describedby={[`${id}-hint`, issue ? `${id}-error` : null].filter(Boolean).join(" ")}
							className={FIELD_CLASS}
						/>
						<p id={`${id}-hint`} className="text-xs text-muted-foreground">{t("save.packageHint")}</p>
						{issue ? <p id={`${id}-error`} className="text-sm text-destructive">{t(`save.packageError.${issue}`)}</p> : null}
					</div>
				);
			})}
			<p className="text-sm text-muted-foreground">{t("save.privacy")}</p>
			{storageFailed ? <p role="alert" className="text-sm text-destructive">{t("save.storageFailed")}</p> : null}
			<div className="flex flex-wrap gap-3">
				<button type="submit" className="pp-cta !min-w-0">
					{t(signedIn ? "save.continueDashboard" : "save.continueSignup")}
				</button>
				<button type="button" className="pp-btn" onClick={onCancel}>
					{t("save.cancel")}
				</button>
			</div>
		</form>
	);
}

export function SavePanel({ checked, idPrefix, appTitle, onPackageChange, navigate = defaultNavigate }: {
	checked: readonly CheckedRow[];
	idPrefix: string;
	appTitle: (item: CheckedRow) => string;
	onPackageChange: (rowId: string, value: string) => void;
	navigate?: (href: string) => void;
}) {
	const { t } = useTranslation("deadlineCheck");
	const [open, setOpen] = useState(false);
	const opener = useRef<HTMLButtonElement>(null);
	const headingId = `${idPrefix}-save`;
	if (!checked.length) return null;

	return (
		<section aria-labelledby={headingId} className="pp-card flex flex-col gap-4 p-4 sm:p-6">
			<div className="flex flex-col gap-1">
				<h2 id={headingId} className="text-xl font-semibold tracking-tight">{t("save.title")}</h2>
				<p className="text-sm text-muted-foreground">{t("save.body")}</p>
			</div>
			{open ? (
				<SaveForm
					checked={checked}
					idPrefix={idPrefix}
					appTitle={appTitle}
					onPackageChange={onPackageChange}
					navigate={navigate}
					onCancel={() => {
						setOpen(false);
						window.setTimeout(() => opener.current?.focus(), 0);
					}}
				/>
			) : (
				<div>
					<button
						ref={opener}
						type="button"
						className="pp-cta !min-w-0"
						onClick={() => {
							setOpen(true);
							window.setTimeout(() => document.getElementById(`${idPrefix}-${checked[0]!.row.id}-package`)?.focus(), 0);
						}}
					>
						{t("save.open")}
					</button>
				</div>
			)}
		</section>
	);
}
