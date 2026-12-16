// First-load bundle ceiling for the web build (runs in the Docker `assets` stage
// right after `vite build`, so every image build enforces it). Reads the built
// app shell, gzips the entry script, its static imports (modulepreload) and the
// entry stylesheets, and compares them with apps/web/bundle-budget.json.
//   node scripts/check-bundle-budget.mjs [distDir] [--report]
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'apps/web/dist';
const budget = JSON.parse(readFileSync(new URL('../apps/web/bundle-budget.json', import.meta.url), 'utf8'));
const shellFile = ['app.html', 'index.html'].map(name => join(dist, name)).find(existsSync);
if (!shellFile) throw new Error(`No app shell in ${dist}`);
const shell = readFileSync(shellFile, 'utf8');
const attr = (pattern) => [...shell.matchAll(pattern)].map(match => match[1]);
const entry = attr(/<script[^>]+type="module"[^>]+src="([^"]+\.js)"/g);
const preload = attr(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g);
const styles = attr(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g);
const size = file => { const bytes = readFileSync(join(dist, file.replace(/^\//, ''))); return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }; };
const sum = files => files.reduce((total, file) => { const { raw, gzip } = size(file); return { raw: total.raw + raw, gzip: total.gzip + gzip }; }, { raw: 0, gzip: 0 });
const measured = { entryJsGzip: sum(entry).gzip, firstLoadJsGzip: sum([...entry, ...preload]).gzip, firstLoadCssGzip: sum(styles).gzip };
const failures = Object.entries(budget.ceilings).filter(([key, ceiling]) => measured[key] > ceiling);
console.log(JSON.stringify({ shell: shellFile, files: { entry, preload, styles }, measured, ceilings: budget.ceilings }));
if (!process.argv.includes('--report') && failures.length) {
  for (const [key, ceiling] of failures) console.error(`Bundle budget exceeded: ${key} = ${measured[key]} B gzip > ${ceiling} B (apps/web/bundle-budget.json)`);
  process.exit(1);
}
