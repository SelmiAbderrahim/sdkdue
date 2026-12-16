import { defineConfig } from "vitest/config";

// Pure schema tests can run without provisioning PostgreSQL. Integration/client
// tests remain mandatory in the normal `make test` database suite.
export default defineConfig({
  test: {
    include: [
      "src/schema/percent-format.test.ts",
      "src/schema/api-key-expiry.test.ts",
      "src/schema/validation*.test.ts",
      "src/schema/timezone.test.ts",
      "src/schema/zod.test.ts",
      "src/schema/deadline-status.test.ts",
      "src/schema/listing-constants.test.ts",
    ],
    pool: "forks",
    maxWorkers: 1,
    minWorkers: 1,
  },
});
