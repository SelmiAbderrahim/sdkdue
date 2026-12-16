import { formattingLocale } from "@/lib/formatting-locale";
import type { InterpolationOptions } from "i18next";

/** Only quantities are localized automatically; identifiers and calendar years stay literal. */
const quantityKeys = new Set([
  "count", "days", "hours", "minutes", "seconds", "milliseconds", "attempts",
  "added", "removed", "existing", "total", "used", "max", "min", "minimum", "limit",
  "current", "resulting", "shown", "remaining", "failed", "failures", "success", "skipped",
  "valid", "up", "down", "degraded", "healthy", "resolved",
  "threshold", "latency", "cooldown", "recovery", "slow", "timeout", "requested",
]);

export const numberInterpolation: InterpolationOptions = {
  escapeValue: false,
  alwaysFormat: true,
  format(value, format, language, options): string {
    const quantity = format === "number" || (!format && quantityKeys.has(typeof options?.interpolationkey === "string" ? options.interpolationkey : ""));
    return quantity && typeof value === "number" && Number.isFinite(value)
      ? new Intl.NumberFormat(formattingLocale(language ?? "en")).format(value)
      : String(value ?? "");
  },
};
