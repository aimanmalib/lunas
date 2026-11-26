import { defineConfig } from "vitest/config";

// Simulator tests: run through scripts/sim.sh flow (needs Docker). Not part of the default unit run.
// One file per simulator container (sim.sh passes the file); sim.sh starts the local server before the first simulator.
export default defineConfig({
  test: {
    include: ["tests/sim/**/*.test.ts"],
    passWithNoTests: false,
    testTimeout: 60_000,
    fileParallelism: false,
  },
});
