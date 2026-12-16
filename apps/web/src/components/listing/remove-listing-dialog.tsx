/**
 * The single "Remove this listing?" window: it names the listing (title, and the package left to right),
 * states the consequence as the bulk window does, offers **Archive instead** (archiving keeps everything and frees a
 * plan place) for a listing that is not archived yet, and opens on Cancel. The typed "DELETE n" contract belongs to
 * the bulk window only (`portfolio-bulk.tsx`).
 *
 * @module components/listing/remove-listing-dialog
 */

import { AlertTriangle, Loader2 } from "lucide-react";
import { Fragment, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PackageName } from "@/components/ui/package-name";

const MARK = "⁣name⁣";

/** A translated sentence with `{{name}}` replaced by a React node, in the language's own word order. */
export function withNode(text: string, node: ReactNode): ReactNode {
	const parts = text.split(MARK);
	return parts.map((part, index) => (
		<Fragment key={index}>
			{part}
			{index < parts.length - 1 && node}
		</Fragment>
	));
}

export interface RemoveListingDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	packageName: string;
	/** An archived listing has no "Archive instead". */
	archived: boolean;
	pending: "remove" | "archive" | null;
	onRemove: () => void;
	onArchive: () => void;
}

export function RemoveListingDialog({ open, onOpenChange, title, packageName, archived, pending, onRemove, onArchive }: RemoveListingDialogProps) {
	const { t } = useTranslation("listing");
	const cancel = useRef<HTMLButtonElement | null>(null);
	const name = (
		<>
			<strong className="font-semibold"><bdi>{title}</bdi></strong> (<PackageName value={packageName} className="font-normal" />)
		</>
	);
	return (
		<AlertDialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
			<AlertDialogContent
				role="alertdialog"
				className="max-w-md"
				data-remove-listing
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					cancel.current?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className="flex items-start gap-2">
						<AlertTriangle className="mt-1 size-5 shrink-0 text-destructive" aria-hidden="true" />
						<span className="min-w-0 break-words">{withNode(t("remove.titleNamed", { name: MARK, interpolation: { escapeValue: false } }), name)}</span>
					</AlertDialogTitle>
					<AlertDialogDescription>{t("remove.body")}</AlertDialogDescription>
					{!archived && <p className="text-sm text-muted-foreground" data-archive-hint>{t("remove.archiveHint")}</p>}
				</AlertDialogHeader>
				<AlertDialogFooter className="gap-2">
					<AlertDialogCancel ref={cancel} className="min-h-11" disabled={Boolean(pending)}>{t("common:actions.cancel")}</AlertDialogCancel>
					{!archived && (
						<Button variant="outline" className="min-h-11" disabled={Boolean(pending)} onClick={onArchive} data-archive-instead>
							{pending === "archive" && <Loader2 className="animate-spin" aria-hidden="true" />}
							{t("remove.archiveInstead")}
						</Button>
					)}
					<Button variant="destructive" className="min-h-11" disabled={Boolean(pending)} onClick={onRemove}>
						{pending === "remove" && <Loader2 className="animate-spin" aria-hidden="true" />}
						{t("remove.action")}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
