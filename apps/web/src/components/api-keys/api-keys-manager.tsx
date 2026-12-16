/**
 * API keys (`/dashboard/api-keys`). Keys authenticate the `/api/v1` REST API a CI job pushes releases to.
 *
 * A ruled table lists the keys with create, revoke (reveal-once secret in the create dialog) and remove-from-list.
 *
 * @module components/api-keys/api-keys-manager
 */

import { Link } from "@tanstack/react-router";
import { BookOpen, KeyRound, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { HelpLink } from "@/components/help/help-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useApiKeys, useRemoveApiKey } from "@/hooks/apiKeys/useApiKeys";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { formatDate } from "@/lib/date-format";
import { guideTarget } from "@/lib/guide/entry";
import type { ApiKey } from "@/types/apiKey";

import { CreateApiKeyDialog } from "./create-api-key-dialog";
import { RevokeApiKeyDialog } from "./revoke-api-key-dialog";

const inactive = (key: ApiKey) => Boolean(key.revokedAt || (key.expiresAt && (!Number.isFinite(Date.parse(key.expiresAt)) || Date.parse(key.expiresAt) <= Date.now())));

export function ApiKeysManager() {
	const { t, i18n } = useTranslation("apiKeys");
	useDocumentTitle(t("title"));
	const accountTimezone = useAccountTimezone();
	const remove = useRemoveApiKey();
	const [createOpen, setCreateOpen] = useState(false);
	const [keyToRevoke, setKeyToRevoke] = useState<ApiKey | null>(null);

	const keysQuery = useApiKeys();
	const keys = [...(keysQuery.data ?? [])].sort((a, b) => Number(inactive(a)) - Number(inactive(b)));
	const { error } = keysQuery;
	const date = (value: string) => formatDate(value, i18n.language, accountTimezone);

	const createButton = (className: string) => (
		<Button {...guideTarget("api-keys.create")} onClick={() => setCreateOpen(true)} className={className}>
			<Plus className="h-4 w-4" aria-hidden="true" />
			{t("create.button")}
		</Button>
	);

	const header = (
		<header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
			<div className="min-w-0">
				<h1 className="app-title">{t("title")}</h1>
				<p className="text-sm text-muted-foreground">{t("description")}</p>
			</div>
			<div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				{/* "Push from CI" and the API documentation stand together. */}
				<HelpLink topic="ci" />
				<Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
					<Link to="/dashboard/api-docs" {...guideTarget("api-keys.docs")}>
						<BookOpen className="h-4 w-4" aria-hidden="true" />
						{t("docsLink")}
					</Link>
				</Button>
				{(keys.length > 0 || keysQuery.isLoading || Boolean(error)) && createButton("w-full shrink-0 sm:w-auto")}
			</div>
		</header>
	);

	return (
		<div className="flex app-page flex-col gap-6">
			{header}

			{remove.error && <p role="alert" className="text-sm text-destructive">{t("removeError")}</p>}
			{error && (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
					<p className="min-w-0 flex-1 text-sm">{t("loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => { void keysQuery.refetch(); }}>{t("common:actions.retry")}</Button>
				</div>
			)}

			{keysQuery.isLoading ? (
				<div className="grid gap-2" aria-hidden="true" data-keys-loading><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
			) : !error && keys.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center">
					<KeyRound className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
					<p className="text-sm text-muted-foreground">{t("list.empty")}</p>
					{createButton("w-full sm:w-auto")}
				</div>
			) : keys.length > 0 ? (
				<div className="overflow-x-auto rounded-lg border bg-card" {...guideTarget("api-keys.list")}>
					<table aria-label={t("title")} className="ledger-table min-w-[560px]">
						<thead>
							<tr>
								<th scope="col">{t("list.name")}</th>
								<th scope="col">{t("list.prefix")}</th>
								<th scope="col">{t("list.created")}</th>
								<th scope="col">{t("list.lastUsed")}</th>
								<th scope="col" className="text-end">{t("list.actions")}</th>
							</tr>
						</thead>
						<tbody>
							{keys.map((key) => (
								<tr key={key.apiKeyId}>
									<td className="min-w-40 break-words">
										<div className="flex flex-wrap items-center gap-2">
											<span className="font-medium">{key.name}</span>
											{key.revokedAt ? <Badge variant="outline">{t("revoked")}</Badge> : inactive(key) ? <Badge variant="outline">{t("expired")}</Badge> : null}
										</div>
										<p className="text-sm text-muted-foreground">{t(key.scope === "read" ? "permissions.read" : "permissions.full")}</p>
										{key.revokedAt ? (
											<p className="text-sm text-muted-foreground">{t("revokedOn", { date: date(key.revokedAt) })}</p>
										) : (
											// A revoked key says it was revoked; its expiry (or lack of one) no longer applies.
											<p className="text-sm text-muted-foreground" data-key-expiry>{key.expiresAt ? t("permissions.expires", { date: date(key.expiresAt) }) : t("permissions.noExpiry")}</p>
										)}
									</td>
									<td><code dir="ltr" className="data text-sm">{key.keyPrefix}…</code></td>
									<td className="data whitespace-nowrap text-muted-foreground">{date(key.createdAt)}</td>
									<td className="data whitespace-nowrap text-muted-foreground">{key.lastUsedAt ? date(key.lastUsedAt) : t("list.never")}</td>
									<td className="text-end">
										{key.revokedAt ? (
											<Button variant="ghost" className="min-h-11" disabled={remove.isPending} aria-label={`${t("remove")} ${key.name}`} onClick={() => remove.mutate(key.apiKeyId)}>{t("remove")}</Button>
										) : (
											!inactive(key) && (
												<Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" aria-label={`${t("revoke.button")} ${key.name}`} onClick={() => setKeyToRevoke(key)}>
													{t("revoke.button")}
												</Button>
											)
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}

			<CreateApiKeyDialog open={createOpen} onOpenChange={setCreateOpen} />
			<RevokeApiKeyDialog open={keyToRevoke !== null} onOpenChange={(open) => { if (!open) setKeyToRevoke(null); }} apiKey={keyToRevoke} />
		</div>
	);
}
