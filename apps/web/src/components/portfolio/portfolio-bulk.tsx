/**
 * Bulk actions on selected listings: the floating toolbar, which publishes its
 * height as `--bulk-toolbar-height` so the list can keep its last rows clear of it, and the typed confirmation
 * for removing listings, which lists every affected name.
 *
 * @module components/portfolio/portfolio-bulk
 */

import { AlertTriangle, Archive, ArchiveRestore, Loader2, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { BulkNameList } from "@/components/dashboard/settings/common/BulkNameList";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ToolbarProps {
	count: number;
	archived: boolean;
	busy: boolean;
	onClear: () => void;
	onArchive: () => void;
	onRestore: () => void;
	onRemove: () => void;
}

/** Space kept between the list's last row and the toolbar. */
export const BULK_TOOLBAR_GAP = 8;

export function BulkListingsToolbar({ count, archived, busy, onClear, onArchive, onRestore, onRemove }: ToolbarProps) {
	const { t } = useTranslation("portfolio");
	const ref = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const node = ref.current;
		if (!node || !count) return;
		const root = document.documentElement;
		// The room the toolbar takes from the window's foot: its height, its distance from the bottom edge (the
		// 16 px offset and any safe area) and an 8 px gap, so the last row and the last card scroll clear of it.
		const publish = () => {
			const box = node.getBoundingClientRect();
			const fromBottom = box.height > 0 ? Math.max(0, window.innerHeight - box.bottom) : 0;
			root.style.setProperty("--bulk-toolbar-height", `${Math.ceil(node.offsetHeight + fromBottom + BULK_TOOLBAR_GAP)}px`);
		};
		publish();
		const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(publish);
		observer?.observe(node);
		window.addEventListener("resize", publish);
		return () => {
			observer?.disconnect();
			window.removeEventListener("resize", publish);
			root.style.removeProperty("--bulk-toolbar-height");
		};
	}, [count]);

	if (!count) return null;
	return (
		<div
			ref={ref}
			role="toolbar"
			aria-label={t("bulk.toolbar")}
			data-bulk-toolbar=""
			className="fixed bottom-4 start-4 end-4 z-40 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 text-card-foreground shadow-sm sm:start-1/2 sm:end-auto sm:-translate-x-1/2 sm:rtl:translate-x-1/2"
		>
			<span className="px-2 text-sm font-medium" aria-live="polite">{t("bulk.selected", { count })}</span>
			<Button variant="ghost" className="min-h-11" onClick={onClear} disabled={busy}>
				<X aria-hidden="true" />
				{t("bulk.clear")}
			</Button>
			{archived ? (
				<Button variant="outline" className="min-h-11" onClick={onRestore} disabled={busy}>
					{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ArchiveRestore aria-hidden="true" />}
					{t("bulk.restore")}
				</Button>
			) : (
				<Button variant="outline" className="min-h-11" onClick={onArchive} disabled={busy}>
					{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Archive aria-hidden="true" />}
					{t("bulk.archive")}
				</Button>
			)}
			<Button variant="destructive" className="min-h-11" onClick={onRemove} disabled={busy}>
				<Trash2 aria-hidden="true" />
				{t("bulk.remove")}
			</Button>
		</div>
	);
}

interface RemoveDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	items: { id: string; name: string }[];
	pending: boolean;
	onConfirm: () => void;
}

/** Removing deletes the listings with their history; the person types the phrase shown to confirm. */
export function RemoveListingsDialog({ open, onOpenChange, items, pending, onConfirm }: RemoveDialogProps) {
	const { t } = useTranslation("portfolio");
	const [typed, setTyped] = useState("");
	const count = items.length;
	const phrase = `DELETE ${count}`;
	const matches = typed.trim().toUpperCase() === phrase;
	useEffect(() => {
		if (!open) setTyped("");
	}, [open]);

	return (
		<AlertDialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
			<AlertDialogContent role="alertdialog" className="max-w-md">
				<AlertDialogHeader>
					<AlertDialogTitle className="flex items-center gap-2">
						<AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden="true" />
						{t("bulk.removeTitle", { count })}
					</AlertDialogTitle>
					<AlertDialogDescription>{t("bulk.removeBody")}</AlertDialogDescription>
				</AlertDialogHeader>
				<div className="grid gap-3">
					<BulkNameList items={items} label={t("bulk.removeList", { count })} showLabel />
					<div className="form-field">
						<Label htmlFor="remove-listings-confirm">{t("bulk.removeConfirm", { phrase })}</Label>
						<Input id="remove-listings-confirm" className="font-mono" dir="ltr" autoComplete="off" spellCheck={false} placeholder={phrase} value={typed} disabled={pending} onChange={(event) => setTyped(event.target.value)} />
					</div>
				</div>
				<AlertDialogFooter>
					<AlertDialogCancel className="min-h-11" disabled={pending}>{t("common:actions.cancel")}</AlertDialogCancel>
					<AlertDialogAction
						className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
						disabled={!matches || pending}
						onClick={(event) => {
							event.preventDefault();
							if (matches) onConfirm();
						}}
					>
						{pending && <Loader2 className="animate-spin" aria-hidden="true" />}
						{t("bulk.removeAction", { count })}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
