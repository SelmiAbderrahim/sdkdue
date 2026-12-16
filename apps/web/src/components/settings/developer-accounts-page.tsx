/**
 * `/dashboard/developer-accounts`: the Play developer accounts the user groups listings by, with how many listings
 * (archived ones included) carry each. Add, edit (label and developer ID), remove. Removing keeps the listings: they lose the label and
 * each listing's history records the change (`removeDeveloperAccount` on the server).
 *
 * @module components/settings/developer-accounts-page
 */

import { isPlayDeveloperId } from "@sdkdue/db/listing-constants";
import { Link } from "@tanstack/react-router";
import { Building2, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { useDeveloperAccounts, useRemoveDeveloperAccount } from "@/hooks/portfolio/usePortfolio";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { requestConfirmation } from "@/lib/confirmation";
import { formatNumber } from "@/lib/number-format";
import { toast } from "@/lib/toast";
import type { DeveloperAccount } from "@/types/portfolio";

import { DeveloperAccountDialog } from "./developer-account-dialog";

export function DeveloperAccountsPage() {
	const { t, i18n } = useTranslation("settings");
	useDocumentTitle(t("developerAccounts.title"));
	const accounts = useDeveloperAccounts();
	const remove = useRemoveDeveloperAccount();
	/** `undefined` closed, `null` adding, an account while renaming. */
	const [editing, setEditing] = useState<DeveloperAccount | null | undefined>(undefined);
	const rows = accounts.data ?? [];

	const removeAccount = async (account: DeveloperAccount) => {
		// Two literal call sites, so the confirmation checks can read each description and its title.
		const confirmed =
			account.listings > 0
				? await requestConfirmation(t("developerAccounts.remove.description", { name: account.label, count: account.listings }), { title: t("developerAccounts.remove.title"), action: t("developerAccounts.remove.action") })
				: await requestConfirmation(t("developerAccounts.remove.descriptionUnused", { name: account.label }), { title: t("developerAccounts.remove.title"), action: t("developerAccounts.remove.action") });
		if (!confirmed) return;
		try {
			await remove.mutateAsync(account.developerAccountId);
			toast.success(t("developerAccounts.remove.done"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("developerAccounts.remove.error")));
		}
	};

	const phone = useMediaQuery("(max-width: 1023px)");
	const identity = (account: DeveloperAccount) => (
		<div className="flex flex-col">
			<span className="break-words font-medium"><bdi>{account.label}</bdi></span>
			{account.playDeveloperId && (
				<bdi dir="ltr" className="data break-all text-xs text-muted-foreground">{account.playDeveloperId}</bdi>
			)}
			{/* A stored ID that breaks the rule is flagged where the account is listed. */}
			{account.playDeveloperId && !isPlayDeveloperId(account.playDeveloperId.trim()) && (
				<span className="mt-1 flex items-start gap-1.5 text-xs text-destructive" data-invalid-play-id>
					<TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
					{t("developerAccounts.invalidPlayId")}
				</span>
			)}
		</div>
	);
	// The count opens the portfolio filtered by the account; zero is plain text.
	const count = (account: DeveloperAccount) =>
		account.listings > 0 ? (
			<Link
				to="/dashboard"
				search={{ account: account.developerAccountId }}
				aria-label={t("developerAccounts.listingsFor", { count: account.listings, name: account.label })}
				className="data inline-flex min-h-11 min-w-11 items-center justify-end font-medium text-primary underline underline-offset-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground"
				data-account-listings
			>
				{formatNumber(account.listings, i18n.language)}
			</Link>
		) : (
			<span className="data">{formatNumber(account.listings, i18n.language)}</span>
		);
	const actions = (account: DeveloperAccount, className: string) => (
		<div className={className}>
			<Button variant="ghost" className="min-h-11" aria-label={t("developerAccounts.editFor", { name: account.label })} onClick={() => setEditing(account)}>
				{t("developerAccounts.edit")}
			</Button>
			<Button
				variant="ghost"
				className="min-h-11 text-destructive hover:text-destructive"
				aria-label={t("developerAccounts.remove.actionFor", { name: account.label })}
				disabled={remove.isPending && remove.variables === account.developerAccountId}
				onClick={() => void removeAccount(account)}
			>
				{t("developerAccounts.remove.action")}
			</Button>
		</div>
	);

	const addButton = (
		<Button className="min-h-11 w-full shrink-0 sm:w-auto" onClick={() => setEditing(null)}>
			<Plus className="h-4 w-4" aria-hidden="true" />
			{t("developerAccounts.add")}
		</Button>
	);

	return (
		<div className="app-page flex flex-col gap-6">
			<header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h1 className="app-title">{t("developerAccounts.title")}</h1>
					<p className="text-sm text-muted-foreground">{t("developerAccounts.description")}</p>
				</div>
				{rows.length > 0 && addButton}
			</header>

			{accounts.error && (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<p className="min-w-0 flex-1 text-sm">{t("developerAccounts.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void accounts.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			)}

			{accounts.isLoading ? (
				<div className="grid gap-2" aria-hidden="true" data-testid="developer-accounts-skeleton">
					<Skeleton className="h-12" />
					<Skeleton className="h-12" />
					<Skeleton className="h-12" />
				</div>
			) : accounts.error ? null : rows.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
					<Building2 className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
					<p className="max-w-prose text-sm text-muted-foreground">{t("developerAccounts.empty")}</p>
					{addButton}
				</div>
			) : (
				phone ? (
					// Below 1024 px one card per account, so Edit and Remove are never off screen.
					<ul className="flex flex-col gap-3" aria-label={t("developerAccounts.table.caption")} data-account-cards>
						{rows.map((account) => (
							<li key={account.developerAccountId} data-account={account.developerAccountId} className="flex flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground">
								{identity(account)}
								<p className="flex flex-wrap items-center gap-x-2 text-sm">
									<span className="text-muted-foreground">{t("developerAccounts.table.listings")}</span>
									{count(account)}
								</p>
								{actions(account, "flex flex-wrap gap-2")}
							</li>
						))}
					</ul>
				) : (
					<div className="rounded-lg border bg-card text-card-foreground">
						<Table className="ledger-table" aria-label={t("developerAccounts.table.caption")}>
							<thead>
								<tr>
									<th scope="col">{t("developerAccounts.table.name")}</th>
									<th scope="col" className="text-end">{t("developerAccounts.table.listings")}</th>
									<th scope="col" className="text-end">{t("developerAccounts.table.actions")}</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((account) => (
									<tr key={account.developerAccountId} data-account={account.developerAccountId}>
										<td>
											<div className="min-w-[10rem]">{identity(account)}</div>
										</td>
										<td className="data text-end">{count(account)}</td>
										<td className="text-end">{actions(account, "flex justify-end gap-1")}</td>
									</tr>
								))}
							</tbody>
						</Table>
					</div>
				)
			)}

			<p className="text-sm text-muted-foreground">
				{/* The one place that says a CSV import creates accounts; the column name is code. */}
				{t("developerAccounts.importHint")} <code dir="ltr" className="data">developer_account</code>.{" "}
				<Link to="/dashboard/import" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground">
					{t("developerAccounts.importLink")}
				</Link>
			</p>

			{editing !== undefined && <DeveloperAccountDialog account={editing} onClose={() => setEditing(undefined)} />}
		</div>
	);
}
