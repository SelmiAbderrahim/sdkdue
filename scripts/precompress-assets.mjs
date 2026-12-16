// Precompress built, content-hashed web assets once at image build (gzip -9) so
// nginx serves them with `gzip_static` instead of compressing on every request.
//   node scripts/precompress-assets.mjs apps/web/dist/assets
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, gzipSync } from 'node:zlib';

const dir = process.argv[2] ?? 'apps/web/dist/assets';
const COMPRESSIBLE = /\.(?:js|mjs|css|svg|json|txt|map)$/;
let files = 0, before = 0, after = 0;
for (const name of readdirSync(dir)) {
  const path = join(dir, name);
  if (!COMPRESSIBLE.test(name) || statSync(path).size < 1024) continue;
  const source = readFileSync(path);
  const compressed = gzipSync(source, { level: constants.Z_BEST_COMPRESSION });
  if (compressed.length >= source.length) continue;
  writeFileSync(`${path}.gz`, compressed);
  files++; before += source.length; after += compressed.length;
}
console.log(`[precompress] ${files} assets: ${before} → ${after} bytes gzip`);
