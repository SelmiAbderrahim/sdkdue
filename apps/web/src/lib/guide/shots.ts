// The how-to guide's screenshots: one WebP per marked step and language, written by `make guide-shots`
// from a disposable walk and recorded in `shots.manifest.json` (width, height, bytes, content hash). The pages read
// only the manifest: an image the manifest does not hold is not drawn, and `make guide-check` fails on it.
import manifest from "./shots.manifest.json";

export interface GuideShotFile {
	width: number;
	height: number;
	bytes: number;
	hash: string;
}
export interface GuideShotManifest {
	version: 1;
	files: Record<string, GuideShotFile>;
}

/** The folder is outside `/guide/` so a language folder never meets a topic slug or passes `isPublicPath`. */
export const GUIDE_SHOTS_PATH = "/guide-shots";
/** Each file is at most this many bytes. */
export const GUIDE_SHOT_MAX_BYTES = 90 * 1024;
/** At most this many marked steps per topic. */
export const GUIDE_SHOTS_PER_TOPIC = 3;
/** The walk's viewport. */
export const GUIDE_SHOT_VIEWPORT = { width: 1280, height: 800 } as const;

export const GUIDE_SHOT_MANIFEST = manifest as GuideShotManifest;

/** `<lng>/<slug>/<step>.webp`: the manifest's key and the file's path under `/guide-shots/`. */
export function guideShotKey(language: string, topic: string, step: string): string {
	return `${language}/${topic}/${step}.webp`;
}

export interface GuideShot extends GuideShotFile {
	src: string;
}

export function guideShot(language: string, topic: string, step: string, files: GuideShotManifest["files"] = GUIDE_SHOT_MANIFEST.files): GuideShot | null {
	const key = guideShotKey(language, topic, step);
	const file = files[key];
	// The hash in the query makes a rewritten picture a new address; nginx revalidates the un-hashed name too.
	return file ? { ...file, src: `${GUIDE_SHOTS_PATH}/${key}?v=${file.hash.slice(0, 12)}` } : null;
}
