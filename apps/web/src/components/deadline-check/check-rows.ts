/**
 * The deadline check's rows and what is derived from them: the engine's answer per complete row (`checkApp`,
 * never a reimplementation) and the apps the hand-off keeps.
 *
 * @module components/deadline-check/check-rows
 */

import type { TargetStatus } from "@sdkdue/db/deadline-status";
import { TITLE_MAX, type FormFactor } from "@sdkdue/db/listing-constants";

import { checkApp, parseApiLevel } from "@/lib/public-rules/check";
import type { HandoffApp } from "@/lib/public-rules/handoff";
import type { PublicRule } from "@/lib/public-rules";

export interface CheckRow {
	id: string;
	/** Optional app name, as typed. */
	name: string;
	formFactor: FormFactor;
	/** The target API level, as typed. */
	level: string;
	/** Asked only when the apps are saved to an account. */
	packageName: string;
}

export const newRow = (id: string): CheckRow => ({ id, name: "", formFactor: "phone_tablet", level: "", packageName: "" });

/** A level was typed but is not one the engine accepts. */
export const hasLevelError = (row: CheckRow): boolean => row.level.trim() !== "" && parseApiLevel(row.level) === null;

export interface CheckedRow {
	row: CheckRow;
	/** 1-based position among all rows ("App 2"). */
	position: number;
	targetSdk: number;
	result: TargetStatus;
}

/** The engine's answer for every complete row, in row order. */
export function checkRows(rows: readonly CheckRow[], rules: readonly PublicRule[], today: string): CheckedRow[] {
	return rows.flatMap((row, index) => {
		const targetSdk = parseApiLevel(row.level);
		return targetSdk === null ? [] : [{ row, position: index + 1, targetSdk, result: checkApp({ formFactor: row.formFactor, targetSdk }, rules, today) }];
	});
}

/** The name a listing gets: the typed name on one line, else its package name. */
export function listingTitle(name: string, packageName: string): string {
	const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX).trim();
	return clean || packageName;
}

export function handoffApps(checked: readonly CheckedRow[]): HandoffApp[] {
	return checked.map(({ row, targetSdk }) => {
		const packageName = row.packageName.trim();
		return { title: listingTitle(row.name, packageName), packageName, formFactor: row.formFactor, targetSdk };
	});
}
