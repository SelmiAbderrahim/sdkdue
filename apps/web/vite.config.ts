import { privateMetadata } from "./private-metadata";
import { localeBootstrap } from "./locale-bootstrap-plugin";
import path from "node:path";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Chunks below this size (bytes) merge into a sibling with the same loading conditions. */
export const MIN_CHUNK_BYTES = 2_000;

export default defineConfig({
	plugins: [privateMetadata(), localeBootstrap(),
		TanStackRouterVite({ target: "react", autoCodeSplitting: true }),
		react(),
	],
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "./src"),
		},
	},
	ssr: {
		noExternal: true,
	},
	build: {
		sourcemap: false,
		// Per-route splitting left the dashboard's first load at 124 script chunks, 83 of them
		// under 2 KB (single icons, small hooks and UI pieces). Rollup merges a side-effect-free chunk below this size
		// into one loaded under the same conditions; measured 2026-12-09: 86 chunks (36 small), entry 542 B smaller.
		// Larger values merged lazy code into the entry and broke `bundle-budget.json`. Client build only.
		rollupOptions: process.argv.includes("--ssr") ? undefined : { output: { experimentalMinChunkSize: MIN_CHUNK_BYTES } },
	},
	server: {
		host: true,
		port: Number(process.env.WEB_PORT ?? 3000),
		proxy: {
			// Dev convenience: proxy API + auth to the server so the browser
			// uses a same-origin path and cookies just work.
			"/api": {
				target: process.env.PUBLIC_SERVER_URL ?? "http://localhost:4000",
				changeOrigin: true,
			},
		},
	},
	preview: {
		host: true,
		port: Number(process.env.WEB_PORT ?? 3000),
	},
});
