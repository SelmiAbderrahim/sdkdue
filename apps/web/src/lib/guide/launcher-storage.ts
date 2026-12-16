// The part of the live guide's device storage the entry chunk reads: whether the launcher is
// shown, whether a guide waits to be resumed or started from a link, the device's copy of the two saved preferences,
// and the sign-out sweep. It knows the shape of what is stored, never the list of guides: `storage.ts`, in the
// runtime's chunk, validates every id before anything starts.
//
// Keys: `sdkdue:guide:<userId>:run|stopped|prefs` in localStorage (per account, so two people on one browser never see
// each other's progress) and `sdkdue:guide:pending` in sessionStorage (a deep link kept while signing in). They hold
// only guide ids, step numbers and dashboard paths (`location.ts`); every access is in try/catch.

export const GUIDE_STORAGE_PREFIX = "sdkdue:guide:";
export const GUIDE_PENDING_KEY = `${GUIDE_STORAGE_PREFIX}pending`;

export type GuideStorageName = "run" | "stopped" | "prefs";

/** The localStorage key of one record of one account. */
export function guideStorageKey(userId: string, name: GuideStorageName): string {
	return `${GUIDE_STORAGE_PREFIX}${userId}:${name}`;
}

export function readStored(storage: () => Storage, key: string): unknown {
	try {
		const raw = storage().getItem(key);
		return raw === null ? null : (JSON.parse(raw) as unknown);
	} catch {
		// Storage refused, or a value this module did not write: nothing was kept.
		return null;
	}
}

export function writeStored(storage: () => Storage, key: string, value: unknown): void {
	try {
		if (value === null) storage().removeItem(key);
		else storage().setItem(key, JSON.stringify(value));
	} catch {
		// Private mode or a full quota: the guide runs without its memory.
	}
}

export const local = (): Storage => window.localStorage;
export const session = (): Storage => window.sessionStorage;

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether this device keeps a guide of this account to resume (a reload interrupted it). */
export function guideRunIsStored(userId: string): boolean {
	const value = readStored(local, guideStorageKey(userId, "run"));
	return isRecord(value) && typeof value.guide === "string";
}

/** Whether the launcher is shown, by the device's copy of the saved preference (on by default). */
export function readGuideLauncherShown(userId: string): boolean {
	const value = readStored(local, guideStorageKey(userId, "prefs"));
	return !isRecord(value) || value.launcher !== false;
}

/** The device's copy of the account's two saved preferences, as the preferences read answered them. */
export function keepGuideSavedPrefs(userId: string, launcher: boolean, completed: readonly unknown[]): void {
	writeStored(local, guideStorageKey(userId, "prefs"), { launcher, completed: completed.filter((id) => typeof id === "string") });
}

/** Whether a link's guide is kept for the visit: the runtime is loaded to look at it. */
export function guideIsPending(): boolean {
	return typeof readStored(session, GUIDE_PENDING_KEY) === "string";
}

/** Keeps a link's guide for the visit, by its shape only; the runtime says whether it is a live guide. */
export function keepPendingGuide(guide: string): void {
	if (guide.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(guide)) writeStored(session, GUIDE_PENDING_KEY, guide);
}

/** Sign-out: every record of the guide on this device goes, for every account, with the pending link. */
export function clearGuideStorage(): void {
	for (const storage of [local, session]) {
		try {
			const store = storage();
			const keys: string[] = [];
			for (let index = 0; index < store.length; index += 1) {
				const key = store.key(index);
				if (key?.startsWith(GUIDE_STORAGE_PREFIX)) keys.push(key);
			}
			for (const key of keys) store.removeItem(key);
		} catch {
			// Storage refused: nothing was kept.
		}
	}
}
