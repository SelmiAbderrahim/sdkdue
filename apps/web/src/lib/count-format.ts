import { formattingLocale } from "@/lib/formatting-locale";
type CountTranslator = (key: string, options: { count: number; formattedCount: string }) => string;

/**
 * Select a complete i18n plural family while keeping localized digits separate
 * from the numeric value used for grammatical selection. New families use
 * {{formattedCount}} so this also works outside the app's interpolation setup.
 */
// Constructing Intl objects is expensive; long lists format thousands of counts per render.
const plurals = new Map<string, Intl.PluralRules>();
const numbers = new Map<string, Intl.NumberFormat>();
function cached<T>(cache: Map<string, T>, key: string, create: () => T): T {
  let value = cache.get(key);
  if (value === undefined) { if (cache.size >= 32) cache.clear(); value = create(); cache.set(key, value); }
  return value;
}

export function formatCount(t: CountTranslator, key: string, count: number, locale: string): string {
  if (!Number.isFinite(count) || count < 0) return "—";
  const category = cached(plurals, locale, () => new Intl.PluralRules(locale)).select(count);
  return t(`${key}_${category}`, { count, formattedCount: cached(numbers, locale, () => new Intl.NumberFormat(formattingLocale(locale))).format(count) });
}
