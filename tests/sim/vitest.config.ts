import { defineConfig } from "vitest/config";

// Simulator tests: run through scripts/sim.sh flow (needs Docker). Not part of the default unit run.
export default defineConfig({
  test: {
    include: ["tests/sim/**/*.test.ts"],
    passWithNoTests: false,
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
