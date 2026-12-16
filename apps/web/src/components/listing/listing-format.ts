/**
 * Formatting shared by the listing detail tabs: API levels, plain numbers, instants in the account time zone and
 * calendar dates. Everything goes through the shared formatters (`lib/number-format`, `lib/date-format`).
 *
 * @module components/listing/listing-format
 */

import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { formatCalendarDate, formatDate } from "@/lib/date-format";
import { formatNumber } from "@/lib/number-format";

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: unknown): value is string {
	return typeof value === "string" && CALENDAR_DATE.test(value);
}

/** A value of another direction (an email, a URL) inside a translated sentence: Unicode first-strong isolate. */
export function isolate(value: string | null | undefined): string {
	return `⁨${value ?? ""}⁩`;
}

export function useListingFormat() {
	const { t, i18n } = useTranslation("listing");
	const timezone = useAccountTimezone();
	const language = i18n.language;
	/** A whole number without grouping (API levels, version codes). */
	const plain = useCallback((value: number | null | undefined) => formatNumber(value, language, { useGrouping: false }) ?? "—", [language]);
	const api = useCallback((value: number | null | undefined) => (value === null || value === undefined ? t("value.notEntered") : t("value.api", { level: plain(value) })), [t, plain]);
	/** An instant (`recordedAt`, `at`, `confirmedAt`) in the account's time zone. */
	const when = useCallback((value: string | null | undefined) => formatDate(value ?? null, language, timezone, { dateStyle: "medium", timeStyle: "short" }), [language, timezone]);
	const day = useCallback((value: string | null | undefined) => formatCalendarDate(value, language), [language]);
	return { plain, api, when, day, timezone };
}
