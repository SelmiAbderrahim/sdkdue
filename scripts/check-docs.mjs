/**
 * Checks the Markdown files (`make docs-check`): every relative link and heading link leads somewhere, every `make` target that a
 * document names exists in the Makefile, and every script or file path in a code span that starts at a top folder exists.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const SKIP = new Set(["node_modules", ".git", "dist", "coverage", "artifacts", "prompts", "prompt-executor", "internal", ".claude", ".opencode"]);
const PATH_ROOTS = /^(apps|packages|docs|scripts|docker|ops|tests|patches|\.github)\/[\w@./-]+$/;

function markdownFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (SKIP.has(entry.name)) return [];
		const file = path.join(dir, entry.name);
		return entry.isDirectory() ? markdownFiles(file) : entry.name.endsWith(".md") && entry.name !== "CLAUDE.local.md" ? [file] : [];
	});
}

/** The id that GitHub gives a heading. */
const slug = (heading) => heading.trim().toLowerCase().replace(/[`*]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
const withoutFences = (text) => text.replace(/^([ \t]*)```[\s\S]*?^\1```/gm, "");
const headings = (file) => new Set([...withoutFences(readFileSync(file, "utf8")).matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => slug(match[1])));

const targets = new Set([...readFileSync(path.join(root, "Makefile"), "utf8").matchAll(/^([a-z][\w-]*(?: [a-z][\w-]*)*):(?!=)/gm)].flatMap((match) => match[1].split(" ")));
const patterns = [...readFileSync(path.join(root, "Makefile"), "utf8").matchAll(/^([a-z][\w-]*)-%:/gm)].map((match) => `${match[1]}-`);
const problems = [];
const files = markdownFiles(root);

for (const file of files) {
	const name = path.relative(root, file);
	const text = readFileSync(file, "utf8");
	const prose = withoutFences(text);
	const links = [...prose.matchAll(/\]\(([^)\s]+)\)/g), ...prose.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
	for (const link of links) {
		if (/^[a-z]+:/i.test(link)) continue;
		const [target, anchor] = link.split("#");
		const full = target ? path.resolve(path.dirname(file), target) : file;
		if (!existsSync(full)) problems.push(`${name}: no such file: ${link}`);
		else if (anchor && statSync(full).isFile() && full.endsWith(".md") && !headings(full).has(anchor)) problems.push(`${name}: no such heading: ${link}`);
	}
	const code = [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
	const fenced = [...text.matchAll(/^[ \t]*```(?:bash|sh)\n([\s\S]*?)^[ \t]*```/gm)].flatMap((match) => match[1].split("\n"));
	for (const line of [...code, ...fenced]) {
		const command = line.replace(/#.*$/, "").trim().match(/^(?:[A-Z_]+=\S+ )*make ((?:[a-z][\w-]*)(?: [a-z][\w-]*)*)/);
		for (const target of command?.[1].split(" ") ?? []) {
			if (!targets.has(target) && !patterns.some((prefix) => target.startsWith(prefix))) problems.push(`${name}: no such make target: ${target}`);
		}
	}
	for (const span of code) {
		if (PATH_ROOTS.test(span) && !existsSync(path.join(root, span))) problems.push(`${name}: no such path: ${span}`);
	}
}

for (const problem of problems) console.error(problem);
if (problems.length) process.exit(1);
console.log(`Checked ${files.length} Markdown files: links, headings, make targets and paths.`);
