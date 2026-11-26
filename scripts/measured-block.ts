// Writes one generated block of docs/measured.md. Each measuring script owns one block id and replaces only that block.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "measured.md");

/** Replaces (or appends) the block `<!-- id:start … -->…<!-- id:end -->` in docs/measured.md. */
export function writeBlock(id: string, lines: readonly string[]): void {
  let doc: string;
  try {
    doc = readFileSync(file, "utf8");
  } catch {
    doc = "# Measured\n\nEvery number in the README, video and description comes from this file. Each block is written by the script named in it.\n\n";
  }
  const block = lines.join("\n");
  const re = new RegExp(`<!-- ${id}:start[\\s\\S]*?<!-- ${id}:end -->`);
  writeFileSync(file, re.test(doc) ? doc.replace(re, () => block) : `${doc.trimEnd()}\n\n${block}\n`);
}
