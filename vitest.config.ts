import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// One run for every workspace. Zero tests is a failure (vitest default), not a pass.
export default defineConfig({
  resolve: {
    alias: { "@lunas/shared": fileURLToPath(new URL("./packages/shared/src/index.ts", import.meta.url)) },
  },
  test: {
    include: ["packages/*/src/**/*.test.ts", "server/src/**/*.test.ts", "apps/*/src/**/*.test.ts", "tests/unit/**/*.test.ts"],
    passWithNoTests: false,
    reporters: process.env["CI"] ? ["dot"] : ["default"],
  },
});
