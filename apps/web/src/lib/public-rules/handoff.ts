/**
 * The deadline check's hand-off into a free account: the apps a person checked on
 * `/deadline-check` are kept in this tab's `sessionStorage` — never in the URL, never on the server — until the
 * first sign-in, where `DeadlineCheckImport` creates them as listings and clears the record.
 *
 * Every read validates the record strictly: anything malformed is removed and read as nothing; a record older
 * than a day is ignored. Every storage access is wrapped, because a browser may refuse storage.
 *
 * @module lib/public-rules/handoff
 */

import { API_LEVEL_MAX, API_LEVEL_MIN, FORM_FACTORS, PACKAGE_NAME_MAX, TITLE_MAX, type FormFactor } from "@sdkdue/db/listing-constants";

import { CHECK_APPS_MAX } from "./check";

export const HANDOFF_KEY = "sdkdue:deadline-check";
/** A hand-off older than this is ignored. */
export const HANDOFF_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** A clock a little ahead of the one that saved the record is not a forged record. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Android application id, two or more segments each starting with a letter. A copy of the pattern of
 * `packageNameSchema` (`@sdkdue/db/validation-listing`): importing that module would pull Zod into the public
 * chunk. `handoff.test.ts` fails when the two differ.
 */
export const PACKAGE_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;

export interface HandoffApp {
	title: string;
	packageName: string;
	formFactor: FormFactor;
	targetSdk: number;
}

export interface Handoff {
	v: 1;
	/** ISO timestamp. */
	savedAt: string;
	apps: HandoffApp[];
}

/** A package name the server accepts (trimmed by the caller). */
export function isPackageName(value: string): boolean {
	return value.length <= PACKAGE_NAME_MAX && PACKAGE_NAME_PATTERN.test(value);
}

const isTitle = (value: unknown): value is string => typeof value === "string" && value.trim() === value && value.length >= 1 && value.length <= TITLE_MAX && !/[\u0000-\u001f\u007f]/.test(value);

function parseApp(value: unknown): HandoffApp | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const app = value as Record<string, unknown>;
	if (Object.keys(app).sort().join(",") !== "formFactor,packageName,targetSdk,title") return null;
	if (!isTitle(app.title)) return null;
	if (typeof app.packageName !== "string" || !isPackageName(app.packageName)) return null;
	if (!(FORM_FACTORS as readonly unknown[]).includes(app.formFactor)) return null;
	if (!Number.isInteger(app.targetSdk) || (app.targetSdk as number) < API_LEVEL_MIN || (app.targetSdk as number) > API_LEVEL_MAX) return null;
	return { title: app.title, packageName: app.packageName, formFactor: app.formFactor as FormFactor, targetSdk: app.targetSdk as number };
}

/** The record when it is exactly what `saveHandoff` writes, else null. Age is not checked here. */
export function parseHandoff(value: unknown): Handoff | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	if (Object.keys(record).sort().join(",") !== "apps,savedAt,v") return null;
	if (record.v !== 1 || typeof record.savedAt !== "string" || !Number.isFinite(Date.parse(record.savedAt))) return null;
	if (!Array.isArray(record.apps) || record.apps.length < 1 || record.apps.length > CHECK_APPS_MAX) return null;
	const apps = record.apps.map(parseApp);
	if (!apps.every((app): app is HandoffApp => app !== null)) return null;
	if (new Set(apps.map((app) => app.packageName)).size !== apps.length) return null;
	return { v: 1, savedAt: record.savedAt, apps };
}

function storage(): Storage | null {
	try {
		return typeof window === "undefined" ? null : window.sessionStorage;
	} catch {
		return null;
	}
}

/** Keep the apps for the first sign-in; false when the browser refused (or the apps are invalid). */
export function saveHandoff(apps: readonly HandoffApp[], now: Date = new Date()): boolean {
	const record = parseHandoff({ v: 1, savedAt: now.toISOString(), apps: apps.map((app) => ({ ...app })) });
	if (!record) return false;
	try {
		const store = storage();
		if (!store) return false;
		store.setItem(HANDOFF_KEY, JSON.stringify(record));
		return true;
	} catch {
		return false;
	}
}

export function clearHandoff(): void {
	try {
		storage()?.removeItem(HANDOFF_KEY);
	} catch {
		// Nothing to do: storage is unavailable.
	}
}

/** The kept apps, or null. A malformed or expired record is removed. */
export function readHandoff(now: Date = new Date()): Handoff | null {
	let raw: string | null = null;
	try {
		raw = storage()?.getItem(HANDOFF_KEY) ?? null;
	} catch {
		return null;
	}
	if (raw === null) return null;
	let record: Handoff | null = null;
	try {
		record = parseHandoff(JSON.parse(raw));
	} catch {
		record = null;
	}
	const age = record ? now.getTime() - Date.parse(record.savedAt) : Number.NaN;
	if (!record || !(age >= -CLOCK_SKEW_MS && age <= HANDOFF_MAX_AGE_MS)) {
		clearHandoff();
		return null;
	}
	return record;
}
