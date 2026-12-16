/**
 * Portfolio toolbar: search, the filters panel (form factor, client, owner, developer account), sort and its
 * direction. Every value is URL state; the page writes it. On phones the filters open in a sheet
 * (`ResponsiveFilters`).
 *
 * @module components/portfolio/portfolio-toolbar
 */

import { FORM_FACTORS, LISTING_SORTS, type FormFactor, type ListingSort } from "@sdkdue/db/listing-constants";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveFilters } from "@/components/ui/responsive-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { guideTarget } from "@/lib/guide/entry";
import type { DeveloperAccount } from "@/types/portfolio";

import { DEFAULT_SORT, type PortfolioSearch } from "./portfolio-search";

/** The sort list names a sort by its column's heading; "Last updated" has no column. */
const SORT_LABELS = { title: "table.listing", status: "table.status", client: "table.client", date: "table.date", updated: "sort.updated" } as const satisfies Record<(typeof LISTING_SORTS)[number], string>;
import { activeFilterCount, hasFilters } from "./portfolio-view";

const ALL = "__all";
export const SEARCH_DELAY_MS = 300;

interface ToolbarProps {
	search: PortfolioSearch;
	/** A patch of the URL state; the page resets the page number. */
	onChange: (patch: Partial<PortfolioSearch>) => void;
	/**
	 * Clears every filter the page's own "Clear filters" clears (`clearFilters`: status, panel filters, search text,
	 * reminder ids; archived view, sort and direction stay). The panel's button used to clear and
	 * count only the four panel filters, so it stayed disabled with a status selected.
	 */
	onClear: () => void;
	clients: readonly string[];
	owners: readonly string[];
	accounts: readonly DeveloperAccount[];
}

/** Types freely; the address follows after a short pause (or at once on Enter). */
function SearchBox({ value, onChange }: { value: string | undefined; onChange: (value: string | undefined) => void }) {
	const { t } = useTranslation("portfolio");
	const [draft, setDraft] = useState(value ?? "");
	const sent = useRef(value);
	useEffect(() => {
		// Only an outside change (clear filters, back button) replaces what is being typed.
		if (value !== sent.current) {
			sent.current = value;
			setDraft(value ?? "");
		}
	}, [value]);
	const send = (next: string) => {
		const trimmed = next.trim() || undefined;
		if (trimmed === sent.current) return;
		sent.current = trimmed;
		onChange(trimmed);
	};
	useEffect(() => {
		const timer = window.setTimeout(() => send(draft), SEARCH_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [draft]);
	return (
		<form role="search" className="relative min-w-0 flex-1 sm:max-w-sm" onSubmit={(event: FormEvent) => { event.preventDefault(); send(draft); }}>
			<Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
			<Input type="search" aria-label={t("search.label")} placeholder={t("search.placeholder")} className="ps-9" maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} />
		</form>
	);
}

function FilterSelect({ id, label, value, options, onChange }: { id: string; label: string; value: string | undefined; options: { value: string; label: string }[]; onChange: (value: string | undefined) => void }) {
	const { t } = useTranslation("portfolio");
	return (
		<div className="form-field">
			<Label htmlFor={id}>{label}</Label>
			<Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
				<SelectTrigger id={id}><SelectValue /></SelectTrigger>
				<SelectContent>
					<SelectItem value={ALL}>{t("filters.all")}</SelectItem>
					{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
				</SelectContent>
			</Select>
		</div>
	);
}

export function PortfolioToolbar({ search, onChange, onClear, clients, owners, accounts }: ToolbarProps) {
	const { t } = useTranslation("portfolio");
	const [open, setOpen] = useState(false);
	const active = activeFilterCount(search);
	const descending = search.dir === "desc";
	const plain = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
	// A filter from a shared link stays choosable even when it matches no listing any more.
	const withCurrent = (values: readonly string[], current: string | undefined) => (current && !values.includes(current) ? [...values, current] : values);

	return (
		<div className="flex flex-col gap-3" {...guideTarget("portfolio.filters")}>
			<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				<SearchBox value={search.q} onChange={(q) => onChange({ q })} />
				<div className="flex flex-wrap items-center gap-2">
					<Button variant="outline" className="min-h-11" aria-expanded={open} aria-controls="portfolio-filters" onClick={() => setOpen((value) => !value)}>
						<SlidersHorizontal aria-hidden="true" />
						{active ? t("actions.filtersActive", { count: active }) : t("actions.filters")}
					</Button>
					<div className="flex items-center gap-1">
						<Label htmlFor="portfolio-sort" className="sr-only">{t("sort.label")}</Label>
						<Select value={search.sort ?? DEFAULT_SORT} onValueChange={(sort) => onChange({ sort: sort as ListingSort })}>
							<SelectTrigger id="portfolio-sort" className="w-auto min-w-44"><SelectValue /></SelectTrigger>
							<SelectContent>
								{LISTING_SORTS.map((sort) => <SelectItem key={sort} value={sort}>{t(SORT_LABELS[sort])}</SelectItem>)}
							</SelectContent>
						</Select>
						<Button
							variant="outline"
							size="icon"
							aria-label={t(descending ? "sort.toAscending" : "sort.toDescending")}
							title={t(descending ? "sort.toAscending" : "sort.toDescending")}
							onClick={() => onChange({ dir: descending ? undefined : "desc" })}
						>
							{descending ? <ArrowDownWideNarrow aria-hidden="true" /> : <ArrowUpNarrowWide aria-hidden="true" />}
						</Button>
					</div>
				</div>
			</div>
			<ResponsiveFilters open={open} onOpenChange={setOpen} id="portfolio-filters">
				<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
					<FilterSelect
						id="filter-form-factor"
						label={t("filters.formFactor")}
						value={search.formFactor}
						options={FORM_FACTORS.map((value) => ({ value, label: t(`common:formFactor.${value}`) }))}
						onChange={(value) => onChange({ formFactor: value as FormFactor | undefined })}
					/>
					<FilterSelect id="filter-client" label={t("filters.client")} value={search.client} options={plain(withCurrent(clients, search.client))} onChange={(client) => onChange({ client })} />
					<FilterSelect id="filter-owner" label={t("filters.owner")} value={search.owner} options={plain(withCurrent(owners, search.owner))} onChange={(owner) => onChange({ owner })} />
					<FilterSelect
						id="filter-account"
						label={t("filters.account")}
						value={search.account}
						options={accounts.map((account) => ({ value: account.developerAccountId, label: account.label }))}
						onChange={(account) => onChange({ account })}
					/>
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					<Button variant="ghost" className="min-h-11" disabled={!hasFilters(search)} onClick={onClear}>{t("actions.clearFilters")}</Button>
					<Button variant="outline" className="min-h-11" onClick={() => setOpen(false)}>{t("actions.done")}</Button>
				</div>
			</ResponsiveFilters>
		</div>
	);
}
