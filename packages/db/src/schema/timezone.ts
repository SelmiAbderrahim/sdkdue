import { z } from "./zod";

/** Validate with the runtime's timezone database, including UTC and aliases. */
// The answer for a zone never changes at runtime; construction is the expensive part.
const validity = new Map<string, boolean>();
export function isValidTimezone(value: string): boolean {
  if (!value || value.length > 100) return false;
  const known = validity.get(value);
  if (known !== undefined) return known;
  let valid: boolean;
  try { new Intl.DateTimeFormat("en", { timeZone: value }); valid = true; }
  catch { valid = false; }
  if (validity.size >= 512) validity.clear();
  validity.set(value, valid);
  return valid;
}

export const timezoneSchema = z.string().refine(isValidTimezone);

export function browserTimezone(): string {
  try {
    const value = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimezone(value) ? value : "UTC";
  } catch { return "UTC"; }
}

// One formatter per zone: wall-time conversion formats many instants in the same zone.
const wallFormats = new Map<string, Intl.DateTimeFormat>();
function wallFormat(timezone: string): Intl.DateTimeFormat {
  let format = wallFormats.get(timezone);
  if (!format) {
    if (wallFormats.size >= 128) wallFormats.clear();
    format = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, calendar: "iso8601", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    wallFormats.set(timezone, format);
  }
  return format;
}

/** The wall clock of `value` in `timezone` as `YYYY-MM-DDTHH:mm:ss` (Latin digits, ISO calendar). */
export function zonedWallTime(value: Date | number, timezone: string): string {
  const parts = wallFormat(timezone).formatToParts(value);
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === name)!.value;
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}`;
}

/**
 * The one instant a wall time `YYYY-MM-DDTHH:mm` names in `timezone`, or null. Nonexistent (skipped by a DST change
 * or a skipped calendar date) and repeated wall times name no single instant and are rejected rather than resolved
 * by silently choosing an offset. Used by the account-zone datetime parser.
 */
export function wallTimeToInstant(value: string, timezone: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !isValidTimezone(timezone)) return null;
  const wall = `${value}:00`;
  const nominal = Date.parse(`${wall}Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 19) !== wall) return null;
  // Sample the offsets on both sides of any nearby transition, including
  // fractional-hour changes and skipped calendar dates. Confirm every candidate
  // by formatting it back into the same zone; exactly one instant must match.
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = nominal + hours * 3_600_000;
    const local = Date.parse(`${zonedWallTime(sample, timezone)}Z`);
    if (Number.isFinite(local)) offsets.add(local - sample);
  }
  const matches = [...offsets].map(offset => nominal - offset).filter(candidate => zonedWallTime(candidate, timezone) === wall);
  return matches.length === 1 ? matches[0]! : null;
}
