/**
 * Compares the license of every package that the running app needs with the table in THIRD_PARTY_NOTICES.md. A license that is not
 * in the table has not been checked against the AGPL yet. Reads the installed packages, starting at the workspace's own dependencies.
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";

const WORKSPACES = ["apps/server", "apps/web", "packages/db"];
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** The folder of `name` as `from` would load it, or null for an optional package of another system. */
function locate(from, name) {
	for (let dir = from; ; dir = path.dirname(dir)) {
		const candidate = path.join(dir, "node_modules", name);
		if (existsSync(path.join(candidate, "package.json"))) return realpathSync(candidate);
		if (dir === path.dirname(dir)) return null;
	}
}

/** What package.json declares, else MIT when the package ships that text, else "none". */
function licenseOf(dir, { license, licenses }) {
	const declared = [license ?? licenses ?? []].flat().map((entry) => (typeof entry === "string" ? entry : entry?.type)).filter(Boolean);
	if (declared.length) return declared.join(" OR ");
	const file = readdirSync(dir).find((name) => /^licen[cs]e/i.test(name));
	return file && /MIT License[\s\S]*Permission is hereby granted, free of charge/i.test(readFileSync(path.join(dir, file), "utf8")) ? "MIT" : "none";
}

const seen = new Map();
const queue = WORKSPACES.map((workspace) => path.resolve(workspace));
while (queue.length) {
	const dir = queue.pop();
	const manifest = readJson(path.join(dir, "package.json"));
	for (const name of Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies })) {
		const found = locate(dir, name);
		if (!found || seen.has(found) || WORKSPACES.some((workspace) => found === path.resolve(workspace))) continue;
		seen.set(found, { name, license: licenseOf(found, readJson(path.join(found, "package.json"))) });
		queue.push(found);
	}
}

const notices = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
const rows = new Map([...notices.matchAll(/^\| `([^`]+)` \| (.+) \|$/gm)].map((match) => [match[1], new Set([...match[2].matchAll(/`([^`]+)`/g)].map(([, name]) => name))]));
const packages = [...seen.values()];
const problems = new Set();
for (const { name, license } of packages) {
	if (!rows.has(license)) problems.add(`${name} has the license ${license}, which is not in the table`);
	else if (license !== "MIT" && !rows.get(license).has(name)) problems.add(`${name} (${license}) is not listed`);
}
for (const [license, names] of rows) {
	for (const name of names) if (!packages.some((entry) => entry.name === name && entry.license === license)) problems.add(`${name} (${license}) is listed but not used`);
}
if (!packages.length) problems.add("no package was read");
for (const problem of problems) console.error(problem);
if (problems.size) process.exit(1);
console.log(`Checked the licenses of ${packages.length} packages.`);
