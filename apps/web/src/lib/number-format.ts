import { formattingLocale } from "@/lib/formatting-locale";
/**
 * One place for how SDKDue prints percentages and timings, so the same underlying
 * value reads the same in every layout (percentages always have two decimal places).
 *
 * @module lib/number-format
 */

export { formatPercent } from "@sdkdue/db/percent-format";

/**
 * A quantity and its unit never wrap apart: ordinary spaces inside one
 * formatted measurement become no-break spaces. Applies to plain strings too
 * (titles, interpolations, chart labels), not only to `<Unit>` renders.
 */
export function keepTogether(text: string): string {
  return text.replace(/ /g, "\u00a0");
}

/**
 * Format a millisecond timing as a grouped, localized quantity ("10,000 ms"). `null` when unusable.
 * Arabic uses the Latin technical symbol "ms" beside its Latin digits: the CLDR
 * abbreviation ("ملي ث") is two words and read as a broken unit in compact cells.
 */
export function formatMilliseconds(value: number | null | undefined, locale: string): string | null {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
	const formattingTag = formattingLocale(locale);
	if (new Intl.Locale(formattingTag).language === "ar") {
		return `${new Intl.NumberFormat(formattingTag, { maximumFractionDigits: 2 }).format(value)}\u00a0ms`;
	}
	return keepTogether(new Intl.NumberFormat(formattingTag, { style: "unit", unit: "millisecond", unitDisplay: "short", maximumFractionDigits: 2 }).format(value));
}

/** Full values for labels/tooltips; missing data stays missing. */
export function formatNumber(value: number | null | undefined, locale: string, options?: Intl.NumberFormatOptions): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(formattingLocale(locale), options).format(value);
}

/** Chart ticks use locale-specific compact notation (English: 6k). */
export function formatNumberTick(value: number | null | undefined, locale: string): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const formatter = new Intl.NumberFormat(formattingLocale(locale), { notation: "compact", maximumFractionDigits: 1 });
  return formatter.formatToParts(value).map(part => part.type === "compact" && part.value === "K" ? "k" : part.value).join("");
}
