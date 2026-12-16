// What the live guide keeps on this device, validated: the running guide and its step (a reload resumes
// it), each stopped guide's place ("Continue from step 3"), the device's copy of the account's two saved preferences,
// and a deep link's id kept for the visit. Only ids, step numbers and dashboard paths are ever written. Lives in the
// runtime's chunk; `launcher-storage.ts` is the entry's part.
import { GUIDE_START_SOURCES, LIVE_GUIDE_IDS, isLiveGuideId, type GuideStartSource, type LiveGuideId } from "@sdkdue/db/guide-ids";
import { GUIDE_PENDING_KEY, guideStorageKey, isRecord, local, readStored, session, writeStored } from "./launcher-storage";
import { guideAddressIsSafe } from "./location";

/** The most steps a guide can have: a stored step beyond it is not a step. */
const STEP_MAX = 200;
/** The most addresses kept per run. */
const ADDRESS_MAX = 40;

export interface GuideStoredRun {
	guide: LiveGuideId;
	/** From 0. */
	step: number;
	source: GuideStartSource;
	/** Per step, the last address of the run where it stood: "Take me there". */
	addresses?: Readonly<Record<number, string>>;
}

export interface GuidePrefs {
	/** Whether the launcher is shown (on by default). */
	launcher: boolean;
	completed: readonly LiveGuideId[];
}

export const GUIDE_DEFAULT_PREFS: GuidePrefs = { launcher: true, completed: [] };

const isStep = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value < STEP_MAX;

function readAddresses(value: unknown): Record<number, string> | undefined {
	if (!isRecord(value)) return undefined;
	const out: Record<number, string> = {};
	let count = 0;
	for (const [key, address] of Object.entries(value)) {
		const step = Number(key);
		if (!isStep(step) || typeof address !== "string" || !guideAddressIsSafe(address)) continue;
		out[step] = address;
		count += 1;
		if (count >= ADDRESS_MAX) break;
	}
	return count > 0 ? out : undefined;
}

/** The running guide of this account on this device, when what is stored is one. */
export function readGuideRun(userId: string): GuideStoredRun | null {
	const value = readStored(local, guideStorageKey(userId, "run"));
	if (!isRecord(value) || !isLiveGuideId(value.guide) || !isStep(value.step)) return null;
	const source = (GUIDE_START_SOURCES as readonly unknown[]).includes(value.source) ? (value.source as GuideStartSource) : "resume";
	const addresses = readAddresses(value.addresses);
	return addresses ? { guide: value.guide, step: value.step, source, addresses } : { guide: value.guide, step: value.step, source };
}

export function writeGuideRun(userId: string, run: GuideStoredRun | null): void {
	if (run === null) return writeStored(local, guideStorageKey(userId, "run"), null);
	const addresses = readAddresses(run.addresses);
	writeStored(local, guideStorageKey(userId, "run"), { guide: run.guide, step: run.step, source: run.source, ...(addresses ? { addresses } : {}) });
}

type StoppedRecord = { step: number; addresses?: Record<number, string> };

function readStoppedRecords(userId: string): Partial<Record<LiveGuideId, StoppedRecord>> {
	const value = readStored(local, guideStorageKey(userId, "stopped"));
	const out: Partial<Record<LiveGuideId, StoppedRecord>> = {};
	if (!isRecord(value)) return out;
	for (const id of LIVE_GUIDE_IDS) {
		const record = value[id];
		if (!isRecord(record) || !isStep(record.step)) continue;
		const addresses = readAddresses(record.addresses);
		out[id] = addresses ? { step: record.step, addresses } : { step: record.step };
	}
	return out;
}

/** Where each stopped guide was left, by id. */
export function readGuideStopped(userId: string): Partial<Record<LiveGuideId, number>> {
	const out: Partial<Record<LiveGuideId, number>> = {};
	for (const [id, record] of Object.entries(readStoppedRecords(userId)) as [LiveGuideId, StoppedRecord][]) out[id] = record.step;
	return out;
}

/** The addresses a stopped guide's run had kept, for "Take me there" when it is continued. */
export function readGuideStoppedAddresses(userId: string, guide: LiveGuideId): Record<number, string> | undefined {
	return readStoppedRecords(userId)[guide]?.addresses;
}

/** Remembers where a guide was stopped, with its run's addresses; `null` forgets it (finished or started again). */
export function writeGuideStopped(userId: string, guide: LiveGuideId, step: number | null, addresses?: Readonly<Record<number, string>>): void {
	const all = readStoppedRecords(userId);
	if (step === null) delete all[guide];
	else if (isStep(step)) {
		const kept = readAddresses(addresses);
		all[guide] = kept ? { step, addresses: kept } : { step };
	}
	writeStored(local, guideStorageKey(userId, "stopped"), Object.keys(all).length > 0 ? all : null);
}

/** The device's copy of the saved preferences; the defaults when it has none. Unknown ids are dropped. */
export function readGuidePrefs(userId: string): GuidePrefs {
	const value = readStored(local, guideStorageKey(userId, "prefs"));
	if (!isRecord(value)) return GUIDE_DEFAULT_PREFS;
	const completed = Array.isArray(value.completed) ? LIVE_GUIDE_IDS.filter((id) => (value.completed as unknown[]).includes(id)) : [];
	return { launcher: value.launcher !== false, completed };
}

export function writeGuidePrefs(userId: string, prefs: GuidePrefs): void {
	writeStored(local, guideStorageKey(userId, "prefs"), { launcher: prefs.launcher, completed: LIVE_GUIDE_IDS.filter((id) => prefs.completed.includes(id)) });
}

/** A deep link's guide, kept for the visit while the person signs in. Read once. */
export function takePendingGuide(): LiveGuideId | null {
	const value = readStored(session, GUIDE_PENDING_KEY);
	writeStored(session, GUIDE_PENDING_KEY, null);
	return isLiveGuideId(value) ? value : null;
}
