/**
 * CSV import in two steps. `preview` plans the file against the portfolio and
 * writes nothing. `apply` plans the same file again under the account lock and
 * writes the plan only if it is the one that was previewed.
 *
 * The token is a signature, not stored state: it binds the account, the file,
 * the previewed outcome of every row and an expiry. A changed file or another
 * account fails the signature; a portfolio that changed in between gives another
 * outcome and asks for a new preview. Applying twice therefore changes nothing.
 *
 * An empty cell keeps the stored value. A row is applied completely or not at
 * all; rows with an error are skipped and the others still go in.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
	apiCreateListing,
	CSV_COLUMNS,
	CSV_MAX_BYTES,
	CSV_MAX_ROWS,
	type CsvColumn,
	db,
	type DbExecutor,
	type DbTransaction,
	developerAccount,
	EXTENSION_STATES,
	type ExtensionState,
	FORM_FACTORS,
	type FormFactor,
	listingExtension,
	listingTarget,
	playListing,
	policyRule,
	type PolicyRuleRow,
	targetFields,
} from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { z } from "zod";
import { readSetupProgress } from "../engagement/setup-progress";
import { ACCOUNT_CAPS } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";
import { issueMessage } from "../../trpc/validation-errors";
import { currentRules } from "../policy/policy-service";
import { formatMessageDate } from "../reminders/message";
import { accountWrite, type Actor, assertWithinListingCap, changes, type EventInput, ListingLimitError, snapshot, writeEvents } from "./account";
import { type CsvLine, parseCsv } from "./csv";
import {
	EXTENSION_FIELDS,
	type ExtensionValues,
	LISTING_FIELDS,
	type ListingInput,
	type ListingValues,
	NEW_LISTING,
	NEW_TARGET,
	resolveExtension,
	resolveListing,
	resolveTarget,
	TARGET_FIELDS,
	type TargetInput,
	type TargetValues,
	bundleDateNotBegun,
	extensionWindowIssue,
} from "./resolve";

const TOKEN_TTL_MS = 30 * 60_000;

/** `over_limit`: refused only because the account holds as many listings as it may; counted apart from `error`. */
export type RowAction = "create" | "update" | "unchanged" | "error" | "over_limit";
export const ROW_ACTIONS: readonly RowAction[] = ["create", "update", "unchanged", "error", "over_limit"];

/**
 * What a row changes, one entry per audit event it writes: the same comparison that writes the events, so the
 * preview and the listing's History can never differ. Ids are replaced by stable keys the `names` of the result
 * resolve (a developer account the file creates: `new:<label>`), and automatic timestamps are left out; a
 * confirmation the change drops shows as its `…ConfirmedBy` going to null.
 */
export interface RowChange {
	type: EventInput["type"];
	before: Record<string, unknown> | null;
	after: Record<string, unknown> | null;
}

export interface RowResult {
	/** Line in the file. */
	line: number;
	packageName: string;
	formFactor: string;
	action: RowAction;
	errors: { column: CsvColumn | null; message: string }[];
	/** Set on a row refused only because the listing cap is reached: the other rows can still be applied. */
	reason?: "over_limit";
	/** Empty for `unchanged`, `error` and `over_limit`. */
	changes: RowChange[];
}

// ---------------------------------------------------------------------------
// The file: header and cells
// ---------------------------------------------------------------------------

const badFile = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

/** At most this many unknown columns are named in one error; the rest are counted. */
export const UNKNOWN_COLUMNS_LISTED = 5;
const COLUMN_NAME_MAX = 40;

/** Optimal string alignment distance (a transposition counts as one edit), bounded by the 40-character cut. */
export function editDistance(a: string, b: string): number {
	const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
	for (let i = 1; i <= a.length; i++) {
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i]![j] = Math.min(rows[i]![j]!, rows[i - 2]![j - 2]! + 1);
		}
	}
	return rows[a.length]![b.length]!;
}

/**
 * The template column an unknown header most likely meant: spaces and hyphens read as underscores, then the closest
 * name within one edit (names under six characters) or two edits; none when two names are equally close.
 */
export function closestColumn(column: string): CsvColumn | null {
	const normal = column.replace(/[\s-]+/g, "_");
	if ((CSV_COLUMNS as readonly string[]).includes(normal)) return normal as CsvColumn;
	const limit = normal.length < 6 ? 1 : 2;
	const ranked = CSV_COLUMNS.map((name) => ({ name, distance: editDistance(normal, name) })).filter(({ distance }) => distance <= limit).sort((a, b) => a.distance - b.distance);
	if (!ranked.length || (ranked[1] && ranked[1].distance === ranked[0]!.distance)) return null;
	return ranked[0]!.name;
}

/** One message naming every unknown column (each quoted, cut to 40 characters, at most five, the rest counted), its closest valid column, and the valid columns. */
function unknownColumnsMessage(unknown: string[], t: Translator): string {
	const named = unknown.slice(0, UNKNOWN_COLUMNS_LISTED).map((raw) => {
		const column = raw.slice(0, COLUMN_NAME_MAX);
		const suggestion = closestColumn(column);
		return suggestion ? t("import.columnSuggestion", { column, suggestion }) : t("import.columnName", { column });
	});
	const list = named.join(t("import.columnListSeparator"));
	const more = unknown.length - named.length;
	const columns = more > 0 ? t("import.columnsAndMore", { columns: list, more }) : list;
	// The message names every valid column too, so the file can be fixed without opening the template.
	const valid = CSV_COLUMNS.join(t("import.columnListSeparator"));
	return unknown.length === 1 ? t("import.unknownColumn", { column: columns, valid }) : t("import.unknownColumns", { columns, valid });
}

function readFile(csv: string, t: Translator): { columns: CsvColumn[]; rows: CsvLine[] } {
	if (Buffer.byteLength(csv, "utf8") > CSV_MAX_BYTES) throw badFile(t("import.tooLarge", { max: CSV_MAX_BYTES / 1_000_000 }));
	const lines = parseCsv(csv);
	if (!lines) throw badFile(t("import.malformed"));
	const [header, ...rows] = lines;
	if (!header || !rows.length) throw badFile(t("import.empty"));
	if (rows.length > CSV_MAX_ROWS) throw badFile(t("import.tooManyRows", { max: CSV_MAX_ROWS }));
	const columns = header.cells.map((cell) => cell.trim().toLowerCase());
	const unknown = [...new Set(columns.filter((column) => !(CSV_COLUMNS as readonly string[]).includes(column)))];
	if (unknown.length) throw badFile(unknownColumnsMessage(unknown, t));
	for (const [index, column] of columns.entries()) {
		if (columns.indexOf(column) !== index) throw badFile(t("import.duplicateColumn", { column }));
	}
	for (const column of ["package_name", "form_factor"] as const) if (!columns.includes(column)) throw badFile(t("import.missingColumn", { column }));
	return { columns: columns as CsvColumn[], rows };
}

interface Row {
	packageName: string;
	formFactor: FormFactor;
	listing: ListingInput;
	developerAccount: string | undefined;
	target: TargetInput;
	extension: { state: ExtensionState; approvedUntil: string | null } | undefined;
}

const BOOLEANS: Readonly<Record<string, boolean>> = { yes: true, true: true, "1": true, no: false, false: false, "0": false };
const listingShape = apiCreateListing.shape;

function readRow(columns: readonly CsvColumn[], { line, cells }: CsvLine, t: Translator): { result: RowResult; row: Row | null } {
	const raw = new Map(columns.map((column, index) => [column, (cells[index] ?? "").trim()]));
	const errors: RowResult["errors"] = [];
	const fail = (column: CsvColumn | null, message: string) => void errors.push({ column, message });
	const read = <S extends z.ZodTypeAny>(column: CsvColumn, schema: S, convert: (value: string) => unknown = (value) => value): z.output<S> | undefined => {
		const value = raw.get(column);
		if (!value) return undefined;
		const parsed = schema.safeParse(convert(value));
		if (parsed.success) return parsed.data as z.output<S>;
		fail(column, issueMessage(parsed.error.issues[0]!, t));
		return undefined;
	};
	const choice = <T extends string>(column: CsvColumn, values: readonly T[]): T | undefined => {
		const value = raw.get(column)?.toLowerCase();
		if (!value) return undefined;
		const found = values.find((item) => item === value);
		if (!found) fail(column, t("import.choice", { values: values.join(", ") }));
		return found;
	};
	const integer = (value: string) => (/^\d{1,10}$/.test(value) ? Number(value) : value);

	if (cells.length > columns.length) fail(null, t("import.tooManyCells"));
	const packageName = read("package_name", listingShape.packageName);
	if (!raw.get("package_name")) fail("package_name", t("validation.required"));
	const formFactor = choice("form_factor", FORM_FACTORS);
	if (!raw.get("form_factor")) fail("form_factor", t("validation.required"));

	const exemptCell = raw.get("exempt")?.toLowerCase();
	const exempt = exemptCell ? BOOLEANS[exemptCell] : undefined;
	if (exemptCell && exempt === undefined) fail("exempt", t("import.choice", { values: "yes, no" }));
	// A file claims an exemption and its reason; it never confirms one. A reason on a row that says the app
	// is not exempt contradicts itself.
	const exemptReason = read("exempt_reason", listingShape.exemptReason);
	if (exempt === false && raw.get("exempt_reason")) fail("exempt_reason", t("import.exemptReasonWithoutExemption"));
	const state = choice("extension_state", EXTENSION_STATES);
	const until = read("extension_until", targetFields.bundleDate);
	if (state === "approved" && !raw.get("extension_until")) fail("extension_until", t("validation.required"));
	if (!raw.get("extension_state") && raw.get("extension_until")) fail("extension_state", t("validation.required"));

	const row = {
		listing: {
			title: read("title", listingShape.title),
			clientName: read("client", listingShape.clientName),
			ownerName: read("owner", listingShape.ownerName),
			ownerEmail: read("owner_email", listingShape.ownerEmail),
			note: read("note", listingShape.note),
			exempt,
			exemptReason,
		},
		developerAccount: read("developer_account", listingShape.title),
		target: {
			targetSdk: read("target_sdk", targetFields.targetSdk, integer),
			versionCode: read("version_code", targetFields.versionCode, integer),
			versionName: read("version_name", targetFields.versionName),
			bundleDate: read("bundle_date", targetFields.bundleDate),
		},
		extension: state ? { state, approvedUntil: until ?? null } : undefined,
	};
	return {
		result: { line, packageName: (raw.get("package_name") ?? "").slice(0, 150), formFactor: (raw.get("form_factor") ?? "").slice(0, 40), action: errors.length ? "error" : "unchanged", errors, changes: [] },
		row: errors.length || !packageName || !formFactor ? null : { ...row, packageName, formFactor },
	};
}

// ---------------------------------------------------------------------------
// The plan: the portfolio in memory, changed row by row
// ---------------------------------------------------------------------------

type Saved<T> = { id: string; values: T; state: "stored" | "new" | "changed" };
interface TargetState extends Saved<TargetValues> {
	formFactor: FormFactor;
	/** The newest extension of each rule. */
	extensions: Map<string, Saved<ExtensionValues>>;
	extensionCount: number;
}
interface ListingState extends Saved<ListingValues> {
	targets: Map<FormFactor, TargetState>;
}

async function readState(executor: DbExecutor, userId: string) {
	const [listings, targets, extensions, accounts, rules] = await Promise.all([
		executor.select().from(playListing).where(eq(playListing.userId, userId)),
		executor.select().from(listingTarget).where(eq(listingTarget.userId, userId)),
		executor
			.select({ extension: listingExtension, cycle: policyRule.cycle, version: policyRule.version })
			.from(listingExtension)
			.innerJoin(policyRule, eq(policyRule.policyRuleId, listingExtension.policyRuleId))
			.where(eq(listingExtension.userId, userId))
			.orderBy(asc(listingExtension.createdAt), asc(listingExtension.extensionId)),
		executor.select({ id: developerAccount.developerAccountId, label: developerAccount.label }).from(developerAccount).where(eq(developerAccount.userId, userId)),
		currentRules(executor),
	]);
	const byPackage = new Map<string, ListingState>();
	const byListing = new Map<string, ListingState>();
	for (const row of listings) {
		const state: ListingState = { id: row.listingId, values: row, state: "stored", targets: new Map() };
		byPackage.set(row.packageName, state);
		byListing.set(row.listingId, state);
	}
	const byTarget = new Map<string, TargetState>();
	for (const row of targets) {
		const state: TargetState = { id: row.listingTargetId, formFactor: row.formFactor, values: row, state: "stored", extensions: new Map(), extensionCount: 0 };
		byListing.get(row.listingId)!.targets.set(row.formFactor, state);
		byTarget.set(row.listingTargetId, state);
	}
	for (const { extension, cycle } of extensions) {
		const target = byTarget.get(extension.listingTargetId)!;
		target.extensions.set(cycle, { id: extension.extensionId, values: extension, state: "stored" });
		target.extensionCount += 1;
	}
	return {
		listings: byPackage,
		accounts: new Map(accounts.map((row) => [row.label.toLowerCase(), row.id])),
		labels: new Map(accounts.map((row) => [row.id, row.label])),
		/** The rules the stored extensions were recorded against (older versions included), for `names`. */
		ruleNames: new Map(extensions.map(({ extension, cycle, version }) => [extension.policyRuleId, { cycle, version }])),
		rules,
	};
}

/** Extensions in a file belong to the newest published rule of the form factor. */
function ruleFor(rules: readonly PolicyRuleRow[], formFactor: FormFactor): PolicyRuleRow | undefined {
	return rules
		.filter((rule) => rule.state === "published" && rule.formFactor === formFactor)
		.sort((a, b) => b.cycle.localeCompare(a.cycle) || (b.effectiveDate ?? "").localeCompare(a.effectiveDate ?? "") || b.version - a.version)[0];
}

async function plan(executor: DbExecutor, actor: Actor, csv: string, t: Translator) {
	const file = readFile(csv, t);
	const state = await readState(executor, actor.userId);
	const now = new Date().toISOString();
	const events: EventInput[] = [];
	const newAccounts: { id: string; label: string }[] = [];
	const seen = new Map<string, number>();

	/** A developer account the file creates has a new random id: it is named by a key that stays the same on apply. */
	const accountKey = (id: unknown): unknown => {
		const created = newAccounts.find((account) => account.id === id);
		return created ? `new:${created.label}` : id;
	};
	const readable = (event: EventInput): RowChange => {
		const clean = (values: Record<string, unknown> | null) => {
			if (!values) return null;
			const kept = Object.entries(values).filter(([field]) => !AUTOMATIC_FIELDS.has(field));
			return Object.fromEntries(kept.map(([field, value]) => [field, field === "developerAccountId" ? accountKey(value) : value]));
		};
		return { type: event.type, before: clean(event.before), after: clean(event.after) };
	};
	/** Names for the keys in `changes`: every rule of the current set and every developer account, the new ones included. */
	const names = () => {
		const developerAccounts: Record<string, string> = Object.fromEntries(state.labels);
		for (const { label } of newAccounts) developerAccounts[`new:${label}`] = label;
		const rules: Record<string, { cycle: string; version: number }> = Object.fromEntries(state.ruleNames);
		for (const rule of state.rules) rules[rule.policyRuleId] = { cycle: rule.cycle, version: rule.version };
		return { rules, developerAccounts };
	};

	const results = file.rows.map((cells): RowResult => {
		const { result, row } = readRow(file.columns, cells, t);
		if (!row) return result;
		const failed = (column: CsvColumn, message: string): RowResult => ({ ...result, action: "error", errors: [{ column, message }] });

		// Every check of the row comes before its first change.
		const key = `${row.packageName}|${row.formFactor}`;
		const earlier = seen.get(key);
		if (earlier !== undefined) return failed("form_factor", t("import.duplicateRow", { line: earlier }));
		const current = state.listings.get(row.packageName);
		const { title } = row.listing;
		if (!current) {
			if (!title) return failed("title", t("import.titleRequired"));
			try {
				assertWithinListingCap(state.listings.size, t);
			} catch (error) {
				if (error instanceof ListingLimitError) {
					// The key is taken, so a second row for the same listing and form factor says it repeats this line.
					seen.set(key, cells.line);
					return { ...failed("package_name", error.message), action: "over_limit", reason: "over_limit" };
				}
				throw error;
			}
		}
		const rule = row.extension ? ruleFor(state.rules, row.formFactor) : undefined;
		const storedTarget = current?.targets.get(row.formFactor);
		if (row.extension) {
			if (!rule) return failed("extension_state", t("import.noRule"));
			if (!storedTarget?.extensions.has(rule.cycle) && (storedTarget?.extensionCount ?? 0) >= ACCOUNT_CAPS.extensionsPerTarget.max) return failed("extension_state", t("errors.itemLimit", { max: ACCOUNT_CAPS.extensionsPerTarget.max }));
		}
		// One bundle-date rule for every path: refuse a date that has not begun anywhere on Earth.
		if (bundleDateNotBegun(storedTarget?.values ?? null, resolveTarget(storedTarget?.values ?? NEW_TARGET, row.target), new Date())) return failed("bundle_date", t("validation.bundleDateFuture"));
		if (row.extension && rule) {
			const held = storedTarget?.extensions.get(rule.cycle);
			const next = resolveExtension(held?.values ?? null, { ...row.extension, policyRuleId: held?.values.policyRuleId ?? rule.policyRuleId }, actor.label, now);
			const outside = extensionWindowIssue(next, rule.cycle, state.rules.filter((item) => item.formFactor === row.formFactor));
			if (outside) {
				const language = t.language ?? "en";
				const vars = { from: formatMessageDate(outside.from, language), ...(outside.until ? { until: formatMessageDate(outside.until, language) } : {}) };
				return failed("extension_until", t(outside.until ? "validation.extensionWindow" : "validation.extensionAfter", vars));
			}
		}
		const label = row.developerAccount;
		if (label && !state.accounts.has(label.toLowerCase())) {
			if (state.accounts.size >= ACCOUNT_CAPS.developerAccounts.max) return failed("developer_account", t("errors.itemLimit", { max: ACCOUNT_CAPS.developerAccounts.max }));
			const account = { id: nanoid(), label };
			newAccounts.push(account);
			state.accounts.set(label.toLowerCase(), account.id);
		}
		seen.set(key, cells.line);
		const before = events.length;

		// Listing
		const input: ListingInput = { ...row.listing, developerAccountId: label ? state.accounts.get(label.toLowerCase()) : undefined };
		let listing = current;
		if (!listing) {
			const values = resolveListing({ packageName: row.packageName, title: title!, ...NEW_LISTING }, input, actor.label, now);
			listing = { id: nanoid(), values, state: "new", targets: new Map() };
			state.listings.set(row.packageName, listing);
			events.push({ listingId: listing.id, type: "listing_created", before: null, after: snapshot(values, LISTING_FIELDS) });
		} else {
			const values = resolveListing(listing.values, input, actor.label, now);
			const changed = changes<ListingValues>(listing.values, values, LISTING_FIELDS);
			if (changed) {
				events.push({ listingId: listing.id, type: "listing_updated", ...changed });
				listing.values = values;
				if (listing.state === "stored") listing.state = "changed";
			}
		}

		// Target
		let target = listing.targets.get(row.formFactor);
		const values = resolveTarget(target?.values ?? NEW_TARGET, row.target);
		if (!target) {
			target = { id: nanoid(), formFactor: row.formFactor, values, state: "new", extensions: new Map(), extensionCount: 0 };
			listing.targets.set(row.formFactor, target);
			events.push({ listingId: listing.id, type: "target_added", before: null, after: { formFactor: row.formFactor, source: "csv", ...snapshot(values, TARGET_FIELDS) } });
		} else {
			const changed = changes<TargetValues>(target.values, values, TARGET_FIELDS);
			if (changed) {
				events.push({ listingId: listing.id, type: "target_updated", before: { formFactor: row.formFactor, ...changed.before }, after: { formFactor: row.formFactor, ...changed.after } });
				target.values = values;
				target.state = "changed";
			}
		}

		// Extension: a file states a claim, it never confirms one.
		if (row.extension && rule) {
			const held = target.extensions.get(rule.cycle);
			const next = resolveExtension(held?.values ?? null, { ...row.extension, policyRuleId: held?.values.policyRuleId ?? rule.policyRuleId }, actor.label, now);
			if (!held) {
				target.extensions.set(rule.cycle, { id: nanoid(), values: next, state: "new" });
				events.push({ listingId: listing.id, type: "extension_added", before: null, after: { formFactor: row.formFactor, ...snapshot(next, EXTENSION_FIELDS) } });
			} else {
				const changed = changes<ExtensionValues>(held.values, next, EXTENSION_FIELDS);
				if (changed) {
					held.values = next;
					held.state = "changed";
					events.push({ listingId: listing.id, type: "extension_updated", before: { formFactor: row.formFactor, ...changed.before }, after: { formFactor: row.formFactor, ...changed.after } });
				}
			}
		}
		const rowChanges = events.slice(before).map((event) => readable(event));
		return { ...result, action: !current ? "create" : events.length > before ? "update" : "unchanged", changes: rowChanges };
	});
	return { results, events, newAccounts, listings: [...state.listings.values()], now, names: names() };

}

/** Timestamps the write sets by itself: never shown as a change of the file. */
const AUTOMATIC_FIELDS: ReadonlySet<string> = new Set(["exemptConfirmedAt", "policyWarningConfirmedAt", "confirmedAt", "source"]);

type Plan = Awaited<ReturnType<typeof plan>>;

async function write(tx: DbTransaction, actor: Actor, { events, newAccounts, listings, now }: Plan): Promise<void> {
	const { userId } = actor;
	if (newAccounts.length) await tx.insert(developerAccount).values(newAccounts.map(({ id, label }) => ({ developerAccountId: id, userId, label })));

	const pick = <T extends object>(row: T, fields: readonly (keyof T)[]) => Object.fromEntries(fields.map((field) => [field, row[field]])) as T;
	const added = listings.filter((listing) => listing.state === "new");
	if (added.length) await tx.insert(playListing).values(added.map(({ id, values }) => ({ listingId: id, userId, ...values })));
	for (const { id, values } of listings.filter((listing) => listing.state === "changed")) {
		await tx
			.update(playListing)
			.set({ ...pick<ListingValues>(values, LISTING_FIELDS), updatedAt: now })
			.where(and(eq(playListing.userId, userId), eq(playListing.listingId, id)));
	}

	const targets = listings.flatMap((listing) => [...listing.targets.values()].map((target) => ({ ...target, listingId: listing.id })));
	const newTargets = targets.filter((target) => target.state === "new");
	if (newTargets.length) {
		await tx
			.insert(listingTarget)
			.values(newTargets.map(({ id, listingId, formFactor, values }) => ({ listingTargetId: id, userId, listingId, formFactor, ...values, source: "csv" as const, sourceUpdatedAt: now })));
	}
	for (const { id, values } of targets.filter((target) => target.state === "changed")) {
		await tx
			.update(listingTarget)
			.set({ ...pick<TargetValues>(values, TARGET_FIELDS), source: "csv", sourceUpdatedAt: now, updatedAt: now })
			.where(and(eq(listingTarget.userId, userId), eq(listingTarget.listingTargetId, id)));
	}

	const extensions = targets.flatMap((target) => [...target.extensions.values()].map((extension) => ({ ...extension, listingTargetId: target.id })));
	const newExtensions = extensions.filter((extension) => extension.state === "new");
	if (newExtensions.length) await tx.insert(listingExtension).values(newExtensions.map(({ id, listingTargetId, values }) => ({ extensionId: id, userId, listingTargetId, ...values })));
	for (const { id, values } of extensions.filter((extension) => extension.state === "changed")) {
		await tx
			.update(listingExtension)
			.set({ ...pick<ExtensionValues>(values, EXTENSION_FIELDS), updatedAt: now })
			.where(and(eq(listingExtension.userId, userId), eq(listingExtension.extensionId, id)));
	}
	await writeEvents(tx, actor, events);
}

// ---------------------------------------------------------------------------
// The token
// ---------------------------------------------------------------------------

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("base64url");
// The outcome covers every row's changes too: a stored value that changes after the preview gives another
// outcome, so apply answers CONFLICT instead of writing over a value nobody saw.
const outcome = (results: readonly RowResult[]) => sha256(JSON.stringify(results.map(({ line, action, changes }) => [line, action, changes])));

function sign(userId: string, csv: string, expires: string, outcomes: string): string {
	const secret = process.env.BETTER_AUTH_SECRET;
	if (!secret) throw new Error("BETTER_AUTH_SECRET is required");
	return createHmac("sha256", secret).update(["sdkdue:csv-import:v2", userId, expires, outcomes, sha256(csv)].join("\n")).digest("base64url");
}

function openToken(token: string, userId: string, csv: string, now: number): string | null {
	const [expires, outcomes, signature, ...rest] = token.split(".");
	if (!expires || !outcomes || !signature || rest.length) return null;
	const given = Buffer.from(signature);
	const expected = Buffer.from(sign(userId, csv, expires, outcomes));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
	return Number(expires) > now ? outcomes : null;
}

// ---------------------------------------------------------------------------
// The two steps
// ---------------------------------------------------------------------------

function summary({ results, newAccounts, names }: Plan) {
	const counts: Record<RowAction, number> = { create: 0, update: 0, unchanged: 0, error: 0, over_limit: 0 };
	for (const { action } of results) counts[action] += 1;
	return { rows: results, counts, names, newDeveloperAccounts: newAccounts.map(({ label }) => label) };
}

export async function previewImport(actor: Actor, csv: string, t: Translator, now = Date.now()) {
	const planned = await plan(db, actor, csv, t);
	const expires = String(now + TOKEN_TTL_MS);
	const outcomes = outcome(planned.results);
	return { ...summary(planned), token: [expires, outcomes, sign(actor.userId, csv, expires, outcomes)].join("."), expiresAt: new Date(Number(expires)).toISOString() };
}

export async function applyImport(actor: Actor, csv: string, token: string, t: Translator, now = Date.now()) {
	const previewed = openToken(token, actor.userId, csv, now);
	if (!previewed) throw new TRPCError({ code: "BAD_REQUEST", message: t("errors.importTokenInvalid") });
	return accountWrite(actor.userId, async (tx) => {
		const planned = await plan(tx, actor, csv, t);
		if (outcome(planned.results) !== previewed) throw new TRPCError({ code: "CONFLICT", message: t("errors.importChanged") });
		await write(tx, actor, planned);
		await readSetupProgress(actor.userId, tx);
		return summary(planned);
	});
}

/** A file that imports as it is: every column, one example row. */
export function importTemplate(): { fileName: string; content: string } {
	const example: Record<CsvColumn, string> = {
		package_name: "com.example.app",
		title: "Example app",
		client: "Example client",
		owner: "Alex Example",
		owner_email: "alex@example.com",
		developer_account: "Example account",
		form_factor: "phone_tablet",
		target_sdk: "35",
		version_code: "120",
		version_name: "1.2.0",
		bundle_date: "2026-06-30",
		extension_state: "requested",
		extension_until: "",
		exempt: "no",
		exempt_reason: "",
		note: "",
	};
	return { fileName: "sdkdue-import-template.csv", content: `﻿${CSV_COLUMNS.join(",")}\r\n${CSV_COLUMNS.map((column) => example[column]).join(",")}\r\n` };
}
