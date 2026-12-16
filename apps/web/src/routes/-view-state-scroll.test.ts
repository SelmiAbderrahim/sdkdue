import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A navigation that only writes a page's view state to the URL (`search` with `replace: true`) keeps the scroll
// position through the router's own `resetScroll: false`.
const src = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name);
	return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});

function viewStateNavigations(source: string): string[] {
	const out: string[] = [];
	for (const match of source.matchAll(/navigate\(\{/g)) {
		let depth = 0;
		let end = match.index! + "navigate(".length;
		for (; end < source.length; end++) {
			if (source[end] === "{") depth++;
			else if (source[end] === "}" && --depth === 0) break;
		}
		const call = source.slice(match.index!, end + 1);
		if (/\bsearch\b/.test(call) && /replace:\s*true/.test(call)) out.push(call);
	}
	return out;
}

describe("view-state navigations keep the scroll position", () => {
	it("pass resetScroll: false on every route and component", () => {
		const missing: string[] = [];
		let seen = 0;
		for (const file of [...files(join(src, "routes")), ...files(join(src, "components"))]) {
			for (const call of viewStateNavigations(readFileSync(file, "utf8"))) {
				seen++;
				if (!/resetScroll:\s*false/.test(call)) missing.push(`${relative(src, file)}: ${call.replace(/\s+/g, " ").slice(0, 120)}`);
			}
		}
		expect(seen).toBeGreaterThanOrEqual(4);
		expect(missing).toEqual([]);
	});
});
