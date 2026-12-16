// Small per-device records of the signed-in app. Closed values only, never record data,
// under the `sdkdue:` prefix; every access in `try`/`catch` (storage may be refused), a malformed value is ignored, and
// sign-out clears them all with the guide's records (`clearAccountRecords`). Entry-safe: no React, no app imports
// beyond the guide's own storage helper.
import { clearGuideStorage } from "@/lib/guide/launcher-storage";

/** The verify-email banner closed for this browser session (it comes back in the next one). */
export const VERIFY_BANNER_KEY = "sdkdue:verify-email-banner";
/** The portfolio's shape at the last visit, per account: `empty` or `list` (the loading skeleton follows it). */
export const PORTFOLIO_SHAPE_PREFIX = "sdkdue:portfolio-shape:";

export type PortfolioShape = "empty" | "list";

const read = (storage: () => Storage, key: string): string | null => {
	try {
		return storage().getItem(key);
	} catch {
		return null;
	}
};
const write = (storage: () => Storage, key: string, value: string): void => {
	try {
		storage().setItem(key, value);
	} catch {
		// Storage refused: the record is simply not kept.
	}
};
const local = () => window.localStorage;
const session = () => window.sessionStorage;

export function verifyBannerDismissed(): boolean {
	return read(session, VERIFY_BANNER_KEY) === "dismissed";
}

export function dismissVerifyBanner(): void {
	write(session, VERIFY_BANNER_KEY, "dismissed");
}

/** The shape remembered for an account; `null` when none or malformed. */
export function readPortfolioShape(userId: string | undefined): PortfolioShape | null {
	if (!userId) return null;
	const value = read(local, `${PORTFOLIO_SHAPE_PREFIX}${userId}`);
	return value === "empty" || value === "list" ? value : null;
}

export function writePortfolioShape(userId: string | undefined, shape: PortfolioShape): void {
	if (userId && readPortfolioShape(userId) !== shape) write(local, `${PORTFOLIO_SHAPE_PREFIX}${userId}`, shape);
}

/** Sign-out: the guide's records, the banner's choice and every account's portfolio shape go. */
export function clearAccountRecords(): void {
	clearGuideStorage();
	for (const storage of [local, session]) {
		try {
			const store = storage();
			const keys: string[] = [];
			for (let index = 0; index < store.length; index += 1) {
				const key = store.key(index);
				if (key === VERIFY_BANNER_KEY || key?.startsWith(PORTFOLIO_SHAPE_PREFIX)) keys.push(key);
			}
			for (const key of keys) store.removeItem(key);
		} catch {
			// Storage refused: nothing was kept.
		}
	}
}
