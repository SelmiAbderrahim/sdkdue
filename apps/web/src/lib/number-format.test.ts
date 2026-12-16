import { formattingLocale } from "@/lib/formatting-locale";
import { describe, expect, it } from "vitest";
import { formatMilliseconds, formatPercent } from "./number-format";

describe("percentages", () => {
	it("prints equal values identically with fixed two-digit precision", () => {
		expect(formatPercent(99.1, "en")).toBe("99.10%");
		expect(formatPercent(99.10, "en")).toBe(formatPercent(99.1, "en"));
		expect(formatPercent(100, "en")).toBe("100.00%");
		expect(formatPercent(0, "en")).toBe("0.00%");
		expect(formatPercent(99.456, "en")).toBe("99.46%");
	});
	it("never rounds an imperfect value up to 100% or a non-zero value down to 0%", () => {
		expect(formatPercent(99.999, "en")).toBe("99.99%");
		expect(formatPercent(99.9951, "en")).toBe("99.99%");
		expect(formatPercent(0.001, "en")).toBe("0.01%");
	});
	it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1, 100.01])("rejects %s instead of fabricating a figure", (value) => {
		expect(formatPercent(value as number | null | undefined, "en")).toBeNull();
	});
	it.each(["en", "ar", "fr", "de", "es"])("uses the %s locale's separators and percent sign", (locale) => {
		const text = formatPercent(99.5, locale)!;
		expect(text).toBe(new Intl.NumberFormat(formattingLocale(locale), { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(0.995));
		expect(formatPercent(99.1, locale)).toBe(new Intl.NumberFormat(formattingLocale(locale), { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(0.991));
	});
});

describe("milliseconds", () => {
	it("groups large values and always carries one unit form", () => {
		expect(formatMilliseconds(10000, "en")).toBe("10,000\u00a0ms");
		expect(formatMilliseconds(0, "en")).toBe("0\u00a0ms");
		expect(formatMilliseconds(1, "en")).toBe("1\u00a0ms");
		expect(formatMilliseconds(10000, "de")).toBe(new Intl.NumberFormat(formattingLocale("de"), { style: "unit", unit: "millisecond", unitDisplay: "short" }).format(10000).replace(/ /g, "\u00a0"));
		expect(formatMilliseconds(10000, "ar")).toBe("10,000\u00a0ms");
		expect(formatMilliseconds(350, "ar")).not.toMatch(/ /);
	});
	it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -5])("returns null for %s", (value) => {
		expect(formatMilliseconds(value as number | null | undefined, "en")).toBeNull();
	});
});

describe("localized numbers and chart ticks", () => {
  it("prints compact English ticks and full grouped tooltip values", async () => {
    const { formatNumber, formatNumberTick } = await import("./number-format");
    expect(formatNumberTick(6000, "en")).toBe("6k");
    expect(formatNumberTick(12300, "en")).toBe("12.3k");
    expect(formatNumber(6000, "en")).toBe("6,000");
    expect(formatNumber(0, "en")).toBe("0");
    expect(formatNumber(-6000, "en")).toBe("-6,000");
  });
  it.each(["en", "ar", "fr", "de", "es"])("uses locale separators and compact scales for %s", async locale => {
    const { formatNumber, formatNumberTick } = await import("./number-format");
    expect(formatNumber(6000.25, locale)).toBe(new Intl.NumberFormat(formattingLocale(locale)).format(6000.25));
    expect(formatNumberTick(6000, locale)).toBe(new Intl.NumberFormat(formattingLocale(locale), { notation: "compact", maximumFractionDigits: 1 }).format(6000).replace("K", "k"));
  });
  it.each([null, undefined, NaN, Infinity])("preserves unavailable numbers for %s", async value => {
    const { formatNumber, formatNumberTick } = await import("./number-format");
    expect(formatNumber(value, "en")).toBeNull();
    expect(formatNumberTick(value, "en")).toBeNull();
  });
});

describe("one numbering system per locale", () => {
	const ARABIC_INDIC = /[٠-٩۰-۹]/;
	it.each(["en", "ar", "fr", "de", "es"])("never prints Arabic-Indic digits for %s", async locale => {
		const { formatNumber, formatNumberTick, formatPercent, formatMilliseconds } = await import("./number-format");
		const samples = [
			formatPercent(99.95, locale), formatPercent(0.5, locale), formatMilliseconds(1234, locale),
			formatNumber(1234567.89, locale), formatNumberTick(6500, locale),
		];
		for (const sample of samples) {
			expect(sample).not.toBeNull();
			expect(sample).not.toMatch(ARABIC_INDIC);
			expect(sample).toMatch(/[0-9]/);
		}
	});

	it("keeps Arabic measurement units in Latin letters without a wrapping space", async () => {
		const { formatMilliseconds, keepTogether } = await import("./number-format");
		const text = formatMilliseconds(350, "ar")!;
		expect(text).toBe("350 ms");
		expect(text).not.toContain(" ");
		expect(keepTogether("350 ms")).not.toContain(" ");
	});
});
