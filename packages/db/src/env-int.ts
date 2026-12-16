/**
 * Integer setting from the environment. Unset, empty (`VAR=` or Compose's
 * `${VAR:-}`), non-numeric and out-of-range values all fall back to the
 * default, so a blank line can never collapse a pool or a concurrency limit to 1.
 */
export function envInt(raw: string | undefined, fallback: number, bounds: { min?: number; max?: number } = {}): number {
	const text = raw?.trim();
	if (!text || !/^-?\d+$/.test(text)) return fallback;
	const value = Number(text);
	if (!Number.isSafeInteger(value)) return fallback;
	if (bounds.min !== undefined && value < bounds.min) return fallback;
	if (bounds.max !== undefined && value > bounds.max) return fallback;
	return value;
}
