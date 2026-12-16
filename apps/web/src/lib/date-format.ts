import { formattingLocale } from "@/lib/formatting-locale";
import { browserTimezone, isValidTimezone, wallTimeToInstant, zonedWallTime } from "@sdkdue/db/timezone";

// Constructing Intl.DateTimeFormat costs far more than formatting with one; lists
// format thousands of timestamps per render. Bounded cache keyed by every input.
const formats = new Map<string, Intl.DateTimeFormat>();
export function dateTimeFormat(locale: string, timezone = browserTimezone(), options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" }) {
  const key = `${locale}|${timezone}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) {
    if (formats.size >= 128) formats.clear();
    format = new Intl.DateTimeFormat(formattingLocale(locale), { ...options, timeZone: isValidTimezone(timezone) ? timezone : "UTC" });
    formats.set(key, format);
  }
  return format;
}

export function formatDate(value: string | number | Date | null, locale: string, timezone?: string, options?: Intl.DateTimeFormatOptions): string {
  if (value == null) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateTimeFormat(locale, timezone, options).format(date) : "—";
}

/**
 * A calendar date (`YYYY-MM-DD`: a rule's effective date, a bundle date, an extension's end). It names a day,
 * not an instant, so it is printed as that day in every time zone.
 */
export function formatCalendarDate(value: string | null | undefined, locale: string, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "—";
  return formatDate(`${value}T00:00:00Z`, locale, "UTC", options);
}

/** IANA identity plus the localized UTC offset at the time being displayed. */
export function formatTimezone(timezone: string, locale: string, at: Date | number = Date.now()): string {
  const zone = isValidTimezone(timezone) ? timezone : "UTC";
  const offset = dateTimeFormat(locale, zone, { timeZoneName: "shortOffset" })
    .formatToParts(at).find(part => part.type === "timeZoneName")?.value;
  return `${zone} (${offset})`;
}

/** Keep both complete dates: compact Intl ranges can hide a date or timezone. */
export function formatDateRange(start: string | number | Date, end: string | number | Date, locale: string, timezone?: string): string {
  const from = formatDate(start, locale, timezone, { dateStyle: "full", timeStyle: "long" });
  const to = formatDate(end, locale, timezone, { dateStyle: "full", timeStyle: "long" });
  return from === "—" || to === "—" ? "—" : `${from} – ${to}`;
}

/** Native datetime-local fields contain wall time in the explicitly named account zone. */
export function formatDateTimeInput(value: string | number | Date, timezone: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && isValidTimezone(timezone) ? zonedWallTime(date, timezone).slice(0, 16) : "";
}

/** Reject nonexistent and repeated wall times rather than silently choosing an offset (`wallTimeToInstant`). */
export function parseDateTimeInput(value: string, timezone: string): string | null {
  const instant = wallTimeToInstant(value, timezone);
  return instant === null ? null : new Date(instant).toISOString();
}
