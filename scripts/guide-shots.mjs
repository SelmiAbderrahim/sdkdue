#!/usr/bin/env node
// How-to guide screenshots, after the walks ran on the disposable project.
//
//   node scripts/guide-shots.mjs convert   raw PNGs → WebP (≤ 90 KB each) in apps/web/public/guide-shots, rewrite the manifest
//   node scripts/guide-shots.mjs check     fail on a marked step without a file in any language, a file missing from the
//                                           manifest or differing from it, a file over the cap, a stray file, or a walk
//                                           problem (a control a step names that was not on screen)
//
// Paths (overridable for tests): GUIDE_SHOTS_WORK (plan.json, report.json, raw/), GUIDE_SHOTS_PUBLIC, GUIDE_SHOTS_MANIFEST.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const WORK = process.env.GUIDE_SHOTS_WORK ?? "artifacts/qa/guide-shots";
const PUBLIC = process.env.GUIDE_SHOTS_PUBLIC ?? "apps/web/public/guide-shots";
const MANIFEST = process.env.GUIDE_SHOTS_MANIFEST ?? "apps/web/src/lib/guide/shots.manifest.json";
const MAX_BYTES = 90 * 1024;
const TOTAL_MAX = 45 * 1024 * 1024;
const WIDTH = 1280;

const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)])) : []);
const sha = (buffer) => createHash("sha256").update(buffer).digest("hex");
const plan = () => JSON.parse(readFileSync(path.join(WORK, "plan.json"), "utf8"));
/** Every `<lng>/<slug>/<step>.webp` the plan pictures. */
const expected = (p) => p.languages.flatMap((lng) => p.topics.flatMap((topic) => topic.steps.filter((step) => step.shot).map((step) => `${lng}/${topic.id}/${step.id}.webp`)));

async function webp(png) {
	for (const quality of [80, 72, 64, 56, 48, 40]) {
		const out = await sharp(png).resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality, effort: 6 }).toBuffer();
		if (out.length <= MAX_BYTES) return out;
	}
	throw new Error(`${png}: over ${MAX_BYTES} bytes even at quality 40`);
}

async function convert() {
	const p = plan();
	const wanted = new Set(expected(p));
	const raw = path.join(WORK, "raw");
	const pngs = walk(raw).filter((file) => file.endsWith(".png"));
	if (pngs.length === 0) throw new Error(`no pictures in ${raw}`);
	for (const png of pngs) {
		const key = path.relative(raw, png).replace(/\.png$/, ".webp").split(path.sep).join("/");
		if (!wanted.has(key)) { console.warn(`skip ${key}: not a pictured step of the plan`); continue; }
		const out = path.join(PUBLIC, key);
		mkdirSync(path.dirname(out), { recursive: true });
		writeFileSync(out, await webp(png));
	}
	// Files for steps the plan no longer pictures go; a partial run (QA_GUIDE_TOPICS) keeps the other topics' files.
	for (const file of walk(PUBLIC)) {
		const key = path.relative(PUBLIC, file).split(path.sep).join("/");
		if (!wanted.has(key)) rmSync(file);
	}
	await writeManifest();
}

function writeManifest() {
	const files = {};
	for (const file of walk(PUBLIC).sort()) {
		const key = path.relative(PUBLIC, file).split(path.sep).join("/");
		files[key] = null;
	}
	return Promise.all(Object.keys(files).map(async (key) => {
		const buffer = readFileSync(path.join(PUBLIC, key));
		const meta = await sharp(buffer).metadata();
		files[key] = { width: meta.width, height: meta.height, bytes: buffer.length, hash: sha(buffer) };
	})).then(() => {
		writeFileSync(MANIFEST, `${JSON.stringify({ version: 1, files }, null, 2)}\n`);
		const total = Object.values(files).reduce((sum, file) => sum + file.bytes, 0);
		console.log(`guide-shots: ${Object.keys(files).length} files, ${(total / 1024 / 1024).toFixed(2)} MB`);
	});
}

async function check() {
	const p = plan();
	const problems = [];
	const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
	const onDisk = new Set(walk(PUBLIC).map((file) => path.relative(PUBLIC, file).split(path.sep).join("/")));
	const wanted = new Set(expected(p));
	for (const key of wanted) {
		if (!onDisk.has(key)) problems.push(`${key}: missing file`);
		if (!manifest.files[key]) problems.push(`${key}: missing from the manifest`);
	}
	for (const key of onDisk) {
		if (!wanted.has(key)) problems.push(`${key}: not a pictured step of the plan`);
		if (!manifest.files[key]) problems.push(`${key}: file not in the manifest`);
	}
	let total = 0;
	for (const [key, entry] of Object.entries(manifest.files)) {
		const file = path.join(PUBLIC, key);
		if (!existsSync(file)) { problems.push(`${key}: in the manifest, no file`); continue; }
		const buffer = readFileSync(file);
		total += buffer.length;
		if (buffer.length > MAX_BYTES) problems.push(`${key}: ${buffer.length} bytes (cap ${MAX_BYTES})`);
		if (buffer.length !== entry.bytes || sha(buffer) !== entry.hash) problems.push(`${key}: differs from its recorded hash`);
		const meta = await sharp(buffer).metadata();
		if (meta.format !== "webp" || meta.width !== entry.width || meta.height !== entry.height) problems.push(`${key}: not the recorded WebP size`);
	}
	if (total > TOTAL_MAX) problems.push(`total ${total} bytes over ${TOTAL_MAX}`);
	const reportFile = path.join(WORK, "report.json");
	if (!existsSync(reportFile)) problems.push("no walk report (run the walks)");
	else for (const failure of JSON.parse(readFileSync(reportFile, "utf8")).failures) problems.push(`walk ${failure.lng} ${failure.topic}${failure.step ? `/${failure.step}` : ""}: ${failure.problem}`);
	console.log(`guide-check: ${onDisk.size} files, ${(total / 1024 / 1024).toFixed(2)} MB, ${problems.length} problem(s)`);
	for (const problem of problems.slice(0, 80)) console.log(`  ${problem}`);
	if (problems.length) process.exit(1);
}

const command = process.argv[2];
if (command === "convert") await convert();
else if (command === "check") await check();
else { console.error("usage: guide-shots.mjs convert|check"); process.exit(2); }
