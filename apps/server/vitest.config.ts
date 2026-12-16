import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		include: ["src/**/*.test.ts"],
		// Never schedule real 30s/2m/10m notification-retry timers during tests —
		// a detached dispatch's backoff would otherwise leak across serial files
		// and trip vitest's worker RPC timeouts. Tests that assert retry behavior
		// pass their own `delaysMs`.
		env: {
			NOTIFICATION_RETRY_DELAYS_MS: "",
			// `make test` runs in a container that has the site's .env. Pin what would
			// change a result, and take the mail key away so no test can send.
			PUBLIC_WEB_URL: "https://sdkdue.test",
			BETTER_AUTH_URL: "",
			TRUSTED_ORIGINS: "",
			REQUIRE_EMAIL_VERIFICATION: "true",
			RESEND_API_KEY: "",
			EMAIL_FROM: "",
			SUPPORT_INBOX_ADDRESS: "",
		},
		// Integration tests share one real Postgres and TRUNCATE between tests —
		// run files serially so they never race on the same database.
		fileParallelism: false,
		globalSetup: ["./test/global-setup.ts"],
		// A real DB / network needs headroom; pure unit tests are unaffected.
		testTimeout: 30_000,
		hookTimeout: 120_000, // first run may pull the postgres image
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "lcov"],
			all: true,
			include: ["src/**/*.ts"],
			exclude: [
				"src/index.ts", // Express + job bootstrap (entry point)
				"src/cluster.ts", // process supervisor entry (forks src/index.ts workers)
				"src/seed.ts", // dev seeding script
				"src/seed-policy-rules.ts", // policy-rule seed runner (thin wrapper)
				"src/policy-rules.ts", // rule file check and apply runner (thin wrapper)
				"src/public-rules-snapshot.ts", // public rule snapshot runner (thin wrapper)
				"src/auth/auth.ts", // better-auth declarative wiring
				"src/**/*.test.ts",
				"src/**/index.ts", // barrel re-exports
				"**/*.d.ts",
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
