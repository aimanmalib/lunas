// Builds the visual harness (tests/visual/phone.html) for screenshots. Not shipped.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));

export default defineConfig({
  root: root("tests/visual"),
  base: "./",
  resolve: { alias: { "@lunas/shared": root("packages/shared/src/index.ts") } },
  build: { outDir: root("tests/visual/dist"), emptyOutDir: true, target: "es2022", rollupOptions: { input: root("tests/visual/phone.html") } },
});
