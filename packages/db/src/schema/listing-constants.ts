// ---------------------------------------------------------------------------
// Closed lists and limits of the portfolio domain, shared by the database, the
// server and the web app. No Zod, no Drizzle and no Node imports.
// ---------------------------------------------------------------------------

export const FORM_FACTORS = ["phone_tablet", "wear_os", "android_tv", "automotive", "xr"] as const;
export type FormFactor = (typeof FORM_FACTORS)[number];

/** In order of precedence for one target (form factor): the first one that applies wins. */
export const DEADLINE_STATUSES = ["exempt", "unverified", "overdue", "extended", "update_blocked", "due", "compliant"] as const;
export type DeadlineStatus = (typeof DEADLINE_STATUSES)[number];

/**
 * The order of a listing's headline, worst first. Unlike the per-target order, a real deadline (`overdue`,
 * `extended`, `update_blocked`) outranks `unverified`, so unconfirmed or invalid data never makes a listing look calmer.
 * The status chips and the `status` sort read `URGENCY_ORDER` instead.
 */
export const LISTING_STATUS_ORDER: readonly DeadlineStatus[] = ["exempt", "overdue", "extended", "update_blocked", "unverified", "due", "compliant"];

/**
 * The order people work in, most urgent first: the listing order with a confirmed exemption last, because it needs no
 * work. The portfolio's status chips and the `status` sort both read it.
 */
export const URGENCY_ORDER: readonly DeadlineStatus[] = [...LISTING_STATUS_ORDER.filter((status) => status !== "exempt"), "exempt"];

export const TARGET_SOURCES = ["manual", "csv", "api"] as const;
export type TargetSource = (typeof TARGET_SOURCES)[number];

export const EXTENSION_STATES = ["requested", "approved", "denied"] as const;
export type ExtensionState = (typeof EXTENSION_STATES)[number];

export const EVIDENCE_KINDS = ["pull_request", "release_note", "build", "play_console", "other"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const EVENT_ACTORS = ["user", "api_key", "csv", "superadmin"] as const;
export type EventActor = (typeof EVENT_ACTORS)[number];

export const LISTING_EVENT_TYPES = [
	"listing_created",
	"listing_updated",
	"listing_archived",
	"listing_restored",
	"target_added",
	"target_updated",
	"target_removed",
	"extension_added",
	"extension_updated",
	"extension_removed",
	"evidence_added",
	"evidence_removed",
	"baseline_verified",
] as const;
export type ListingEventType = (typeof LISTING_EVENT_TYPES)[number];

export const POLICY_RULE_STATES = ["published", "provisional", "retired"] as const;
export type PolicyRuleState = (typeof POLICY_RULE_STATES)[number];

export const REMINDER_LOG_STATUSES = ["pending", "sent", "failed", "skipped"] as const;
export const REGISTER_FORMATS = ["csv", "pdf"] as const;
export const BASELINE_STATUSES = ["pending", "in_review", "verified"] as const;
export type BaselineStatus = (typeof BASELINE_STATUSES)[number];

export const LISTING_SORTS = ["status", "title", "client", "date", "updated"] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

/** Android API levels the product accepts; a typo such as 350 is refused. */
export const API_LEVEL_MIN = 1;
export const API_LEVEL_MAX = 99;
/** The largest `versionCode` Google Play accepts. */
export const VERSION_CODE_MAX = 2_100_000_000;

export const TITLE_MAX = 200;
export const LABEL_MAX = 120;
/** A Play developer ID is the number Play Console shows for the account: digits only, at most this many. */
export const PLAY_DEVELOPER_ID_MAX = 20;
export const PLAY_DEVELOPER_ID_PATTERN = /^[0-9]+$/;
/**
 * Whether a (trimmed) Play developer ID is acceptable: empty, or digits only within the bound. One test for the
 * server schema, the edit dialog and the accounts list (a stored `abc!!` was never flagged).
 */
export function isPlayDeveloperId(value: string): boolean {
	return value === "" || (value.length <= PLAY_DEVELOPER_ID_MAX && PLAY_DEVELOPER_ID_PATTERN.test(value));
}
export const NOTE_MAX = 2000;
export const URL_MAX = 2048;
export const PACKAGE_NAME_MAX = 150;
export const LISTING_BULK_MAX = 500;

export const DEFAULT_REMINDER_STAGES: readonly number[] = [90, 60, 30, 14, 7, 1];
export const REMINDER_STAGES_MAX = 10;
export const REMINDER_STAGE_DAYS_MAX = 365;
/** "On the date": a stage every plan has, shown as a fixed stage wherever stages are listed. */
export const REMINDER_DAY_OF_STAGE = 0;
/** A plan's stages as the job uses them: unique, the fixed day-of stage added, most days before the date first. */
export function stagesWithDayOf(stagesDays: readonly number[]): number[] {
	return [...new Set([...stagesDays, REMINDER_DAY_OF_STAGE])].sort((a, b) => b - a);
}
/**
 * After the governing date an `overdue` target is reminded every `overdueEveryDays` days (account setting; 0 = off),
 * until it is fixed or until `OVERDUE_REMINDER_MAX_AGE_DAYS` after its governing date.
 */
export const DEFAULT_OVERDUE_REMINDER_DAYS = 7;
export const OVERDUE_REMINDER_DAYS_MAX = 30;
export const OVERDUE_REMINDER_MAX_AGE_DAYS = 365;
/** Local hour (account time zone) from which a stage that falls on today is sent. */
export const REMINDER_SEND_HOUR = 9;
/** A failed reminder send is claimed again at most this many times in all. */
export const REMINDER_MAX_ATTEMPTS = 4;
/** "Prepared for" on a register export. */
export const REGISTER_PREPARED_FOR_MAX = 120;
/** Listings a reminder link may name in the portfolio filter (`?ids=`). */
export const PORTFOLIO_IDS_MAX = 50;

export const CSV_MAX_BYTES = 1_000_000;
export const CSV_MAX_ROWS = 500;
export const CSV_COLUMNS = [
	"package_name",
	"title",
	"client",
	"owner",
	"owner_email",
	"developer_account",
	"form_factor",
	"target_sdk",
	"version_code",
	"version_name",
	"bundle_date",
	"extension_state",
	"extension_until",
	"exempt",
	"exempt_reason",
	"note",
] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];

/**
 * The setup checklist's steps, in order (`account_preference.setupStepsDone` holds the ones seen complete).
 */
export const SETUP_STEP_IDS = ["listing", "portfolio", "reminders", "export"] as const;
export type SetupStepId = (typeof SETUP_STEP_IDS)[number];
export const isSetupStepId = (value: unknown): value is SetupStepId => typeof value === "string" && (SETUP_STEP_IDS as readonly string[]).includes(value);
