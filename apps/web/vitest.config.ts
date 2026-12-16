import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "./src"),
		},
	},
	test: {
		environment: "jsdom",
		globals: true,
		setupFiles: ["./src/test/setup.ts"],
		include: ["src/**/*.test.{ts,tsx}"],
		// The suite runs inside the Docker build stage on a loaded builder, where
		// interaction-heavy component tests (many sequential userEvent steps) can
		// exceed the 5 s default without being wrong. Keep a generous ceiling.
		testTimeout: 30_000,
		hookTimeout: 30_000,
		// The image build runs the tests with the site's own settings. Pin them, so the tests see the same
		// values everywhere; a test about a set or unset value stubs it.
		env: {
			VITE_APP_URL: "",
			VITE_OPERATOR_NAME: "",
			VITE_OPERATOR_ADDRESS: "",
			VITE_OPERATOR_COUNTRY: "",
			VITE_HOSTING_PROVIDER: "",
			VITE_HOSTING_COUNTRY: "",
			VITE_SUPPORT_EMAIL: "",
			VITE_SOURCE_REPOSITORY_URL: "",
		},
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "lcov"],
			all: true,
			// Coverage is enforced over the application's logic and interactive
			// product surface: services, hooks, utilities, and the feature
			// components + shared dashboard components.
			include: [
				"src/hooks/**/*.{ts,tsx}",
				"src/services/**/*.{ts,tsx}",
				"src/lib/utils.ts",
				"src/lib/locales.ts",
				"src/lib/site.ts",
				"src/lib/operator.ts",
				"src/lib/number-format.ts",
				"src/lib/optimistic-cache.ts",
				"src/lib/api/extractErrorMessage.ts",
				"src/components/channels/**/*.tsx",
				"src/components/api-keys/**/*.tsx",
				"src/components/auth/**/*.tsx",
				"src/components/dashboard/**/*.tsx",
				"src/components/support/**/*.tsx",
			],
			exclude: [
				// Generated
				"src/routeTree.gen.ts",
				// App / router / i18n / auth-client bootstrap (config, not logic)
				"src/main.tsx",
				"src/i18n.ts",
				"src/lib/auth-client.ts",
				"src/lib/api/trpc.ts", // tRPC client transport setup
				"src/routes/**", // router composition / route shells
				"src/prerender/**", // SSR build entry
				// shadcn/ui primitives (third-party-derived)
				"src/components/ui/**",
				// Presentational marketing
				"src/components/landing/**",
				// Type-only + test infra
				"src/types/**",
				"src/test/**",
				"**/*.d.ts",
				"**/*.test.{ts,tsx}",
			],
			thresholds: {
				statements: 100,
				branches: 100,
				functions: 100,
				lines: 100,
			},
		},
	},
});
