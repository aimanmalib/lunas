// Build-time values come from config/lunas.toml (house rule 3): change the shop name there, not in code.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { defineConfig } from "vite";

const root = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const config = parse(readFileSync(root("config/lunas.toml"), "utf8")) as { demo?: { shop?: { name?: unknown } } };
const shopName = config.demo?.shop?.name;
if (typeof shopName !== "string" || shopName === "") throw new Error("config/lunas.toml: demo.shop.name is missing");

export default defineConfig({
  base: "./",
  resolve: { alias: { "@lunas/shared": root("packages/shared/src/index.ts") } },
  define: { __LUNAS_SHOP_NAME__: JSON.stringify(shopName) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
});
