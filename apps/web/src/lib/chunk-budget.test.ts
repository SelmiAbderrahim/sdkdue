import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Small side-effect-free chunks are merged on the client build, the SSR prerender build is
// left alone, and the ceilings in bundle-budget.json are never raised to make room for it.
describe("client chunk merging", () => {
  const config = readFileSync("vite.config.ts", "utf8");
  it("merges chunks below the measured threshold on the client build only", () => {
    expect(config).toMatch(/export const MIN_CHUNK_BYTES = 2_000;/);
    expect(config).toContain('rollupOptions: process.argv.includes("--ssr") ? undefined : { output: { experimentalMinChunkSize: MIN_CHUNK_BYTES } }');
  });
  // A ceiling moves only by a measured amount, recorded in bundle-budget.json's comment. Chunk merging never moves one.
  it("keeps the first-load ceilings", () => {
    const { ceilings } = JSON.parse(readFileSync("bundle-budget.json", "utf8")) as { ceilings: Record<string, number> };
    expect(ceilings).toEqual({ entryJsGzip: 183500, firstLoadJsGzip: 183500, firstLoadCssGzip: 13500 });
  });
});
