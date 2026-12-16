import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Only the launcher, the bridge, the storage reads and the `guideTarget` / `guideDid` helpers may be in
// the entry chunk. A module the entry imports is in the entry whole, so these files import no value from the engine,
// the registry of targets, the guides, the topics or the words (types are erased). `@sdkdue/db/guide-ids` is pure and
// its unused lists are tree-shaken away; the launcher reads only the live ids.
const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "../..");

/** The modules the entry chunk may hold, by path from `apps/web/src`. */
export const GUIDE_ENTRY_MODULES = [
	"lib/guide/entry.ts",
	"lib/guide/bridge.ts",
	"lib/guide/launcher-storage.ts",
	"lib/guide/location.ts",
	"lib/guide/launcher-zone.ts",
	"lib/guide/final-signals.ts",
	"components/guide/guide-launcher.tsx",
	"components/guide/guide-mount.tsx",
];

/** What an entry module may never import a value from. */
const FORBIDDEN = [/\/engine$/, /\/targets$/, /\/rules$/, /\/guides(\/|$)/, /\/topics$/, /\/catalogue$/, /\/storage$/, /\/dom$/, /\/place$/, /\/search$/, /\/words$/, /\/text$/, /^@sdkdue\/db\/posthog/, /guide-runtime/, /guide-host/, /guide-cards/, /guide-picker/];

function valueImports(source: string): string[] {
	const out: string[] = [];
	for (const match of source.matchAll(/^\s*import\s+(type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']/gm)) {
		if (match[1]) continue;
		const names = match[2]!.trim();
		// `import { type A, type B } from` imports no value.
		if (/^\{[^}]*\}$/.test(names) && names.slice(1, -1).split(",").every((name) => !name.trim() || name.trim().startsWith("type "))) continue;
		out.push(match[3]!);
	}
	for (const match of source.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) out.push(match[1]!);
	return out;
}

describe("the entry chunk's share of the live guide", () => {
	it("imports no value from the engine, the registry, the guides or the words", () => {
		for (const file of GUIDE_ENTRY_MODULES) {
			let source: string;
			try {
				source = readFileSync(resolve(src, file), "utf8");
			} catch {
				continue;
			}
			const bad = valueImports(source).filter((from) => FORBIDDEN.some((pattern) => pattern.test(from)));
			expect(bad, file).toEqual([]);
			// The lazy part is reached only through a dynamic import.
			expect(/import\s*\(\s*["'][^"']*(engine|guides|topics)["']/.test(source), file).toBe(false);
		}
	});

	it("reads the import list as written", () => {
		expect(valueImports('import { a } from "./engine";\nimport type { B } from "./targets";\nimport { type C } from "./rules";\nimport "./side";')).toEqual(["./engine", "./side"]);
	});
});
