// Reads state/secrets.env (mode 0600, outside git). Values are kept in memory only: never printed, logged or passed in argv.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Secrets = Readonly<Record<string, string>>;

const KEY = /^[A-Z][A-Z0-9_]*$/;

/** Parses KEY=VALUE lines. Blank lines and # comments are skipped; values may be wrapped in double quotes. */
export function parseSecrets(text: string): Secrets {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) throw new Error("secrets.env: a line is not KEY=VALUE");
    const key = line.slice(0, eq).trim();
    if (!KEY.test(key)) throw new Error("secrets.env: a key is not UPPER_SNAKE_CASE");
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

export function formatSecrets(secrets: Secrets): string {
  const lines = Object.keys(secrets)
    .sort()
    .map((k) => {
      const v = secrets[k] ?? "";
      if (!KEY.test(k) || /[\r\n"]/.test(v)) throw new Error("secrets.env: refusing to write an unsafe key or value");
      return `${k}="${v}"`;
    });
  return `# Lunas secrets. Mode 0600. Never commit, print or paste this file.\n${lines.join("\n")}\n`;
}

export function secretsPath(repoRoot: string): string {
  return process.env["LUNAS_SECRETS"] ?? join(repoRoot, "state", "secrets.env");
}

/** Missing file = no secrets. A file readable by group or others is refused. */
export function readSecrets(path: string): Secrets {
  if (!existsSync(path)) return {};
  if ((statSync(path).mode & 0o077) !== 0) throw new Error("secrets.env must be mode 0600 (chmod 600)");
  return parseSecrets(readFileSync(path, "utf8"));
}

/** Writes atomically with mode 0600 (temp file + rename), keeping keys it was not asked to change. */
export function writeSecrets(path: string, secrets: Secrets): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, formatSecrets(secrets), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}
