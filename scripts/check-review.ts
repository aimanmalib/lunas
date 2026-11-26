// H9 (PRD §2): the Even Hub reviewer checklist without hardware. Run by scripts/evenhub.sh pack on the exact folder it packs.
//   npx tsx scripts/check-review.ts --stage <folder packed into the .ehpk> [--ehpk <file>] [--offline] [--write]
// --offline skips the live privacy page check (reported as SKIP, which never passes the run with --write).
// --write replaces the H9 block in docs/measured.md. Exit code 1 when any check fails.
// Secret values from state/secrets.env are compared in memory and never printed.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { mnemonicWordList } from "@ton/crypto";
import { parse } from "smol-toml";
import en from "../locales/en.json" with { type: "json" };
import ms from "../locales/ms.json" with { type: "json" };
import { Controller } from "../apps/g2/src/controller.js";
import { OS_EVENT } from "../apps/g2/src/events.js";
import { PrefsStore } from "../apps/g2/src/prefs.js";
import { settingsFromToml } from "../apps/g2/src/settings.js";
import { FakeApi, FakeDisplay, ManualClock, MemoryKv } from "../apps/g2/src/testing/fakes.js";
import { readSecrets, secretsPath } from "../server/src/secrets.js";
import { writeBlock } from "./measured-block.js";

type Result = { readonly id: string; readonly check: string; readonly status: "PASS" | "FAIL" | "SKIP"; readonly detail: string };
type App = { name: string; version: string; permissions: { name: string; whitelist?: string[] }[] };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const stage = opt("--stage");
const ehpk = opt("--ehpk");
if (!stage) {
  console.error("usage: check-review.ts --stage <dir> [--ehpk <file>] [--offline] [--write]");
  process.exit(64);
}

const toml = parse(readFileSync(join(root, "config", "lunas.toml"), "utf8")) as Record<string, unknown> & {
  links: { public_origin: string };
  web: { privacy_path: string };
};
const app = JSON.parse(readFileSync(join(root, "apps", "g2", "app.json"), "utf8")) as App;
const messages = { en, ms } as const;
const origin = toml.links.public_origin;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
const staged = files(stage).map((p) => ({ path: relative(stage, p), text: readFileSync(p, "latin1") }));
const bundle = staged.filter((f) => /\.(js|html|css)$/.test(f.path)).map((f) => f.text).join("\n");

const results: Result[] = [];
const add = (id: string, check: string, ok: boolean | "skip", detail: string): void => {
  results.push({ id, check, status: ok === "skip" ? "SKIP" : ok ? "PASS" : "FAIL", detail });
};

// 1. Name: at most 20 characters and no "Even" (reviewer rule).
add("name", "App name ≤ 20 characters, without “Even”", app.name.length <= 20 && !/even/i.test(app.name), `“${app.name}” (${app.name.length})`);

// 2. Permissions: every declared one is used by the packed code and nothing undeclared is used.
const declared = app.permissions.map((p) => p.name).sort();
// The SDK ships audioControl in every bundle, so "used" means our own lens code calls it.
const g2src = join(root, "apps", "g2", "src");
const usesMic = files(g2src).some((p) => /\.ts$/.test(p) && !/\.test\.ts$|[\\/]testing[\\/]/.test(p) && /\baudioControl\s*\(/.test(readFileSync(p, "utf8")));
const net = app.permissions.find((p) => p.name === "network");
const netOk = !!net && JSON.stringify(net.whitelist) === JSON.stringify([origin]) && bundle.includes(origin);
const micOk = usesMic === declared.includes("g2-microphone");
add(
  "permissions",
  "Declared permissions = used",
  netOk && micOk && declared.every((n) => n === "network" || n === "g2-microphone"),
  `declared [${declared.join(", ")}]; network whitelist ${net?.whitelist?.join(" ") ?? "none"} found in bundle: ${bundle.includes(origin)}; microphone used: ${usesMic}`,
);

// 3–4. First run and exit dialog: the real controller on an empty store, once per language.
async function firstRun(lang: keyof typeof messages): Promise<{ main: string; hint: string; exits: number }> {
  const clock = new ManualClock();
  const display = new FakeDisplay();
  const settings = settingsFromToml(toml, "http://review.invalid", "review@1");
  const ctl = new Controller({ display, api: new FakeApi(clock), prefs: new PrefsStore([new MemoryKv()]), settings, messages, clock, defaultLanguage: lang, log: () => undefined });
  await ctl.start();
  await ctl.settled();
  const v = display.last();
  const main = v?.layout === "text" ? v.lines.main : "";
  const hint = v?.layout === "text" ? v.lines.hint : "";
  display.press({ textEvent: { eventType: OS_EVENT.DOUBLE_CLICK } });
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  await ctl.settled();
  return { main, hint, exits: display.exits };
}
const runs = await Promise.all((Object.keys(messages) as (keyof typeof messages)[]).map(async (l) => [l, await firstRun(l)] as const));
add(
  "first-run",
  "First run shows a usable screen with a hint",
  runs.every(([l, r]) => r.main === messages[l]["screen.ready.title"] && r.hint.length > 0),
  runs.map(([l, r]) => `${l}: “${r.main}” / “${r.hint}”`).join("; "),
);
add("exit", "Double tap at the root opens the system exit dialog", runs.every(([, r]) => r.exits === 1), runs.map(([l, r]) => `${l}: ${r.exits}`).join("; "));

// 5. No secrets in what gets packed.
const words = new Set(mnemonicWordList);
// A phrase is 12+ BIP39 words separated by spaces only (identifiers such as "screen.ready.title" are not phrases).
const mnemonicRun = (text: string): boolean =>
  [...text.matchAll(/\b(?:[a-z]+ +){11,}[a-z]+\b/g)].some((m) => {
    let run = 0;
    for (const w of m[0].split(/ +/)) {
      run = words.has(w) ? run + 1 : 0;
      if (run >= 12) return true;
    }
    return false;
  });
const patterns: [string, RegExp][] = [
  ["telegram bot token", /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/],
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["generic secret assignment", /(api[_-]?key|secret|token|mnemonic)["']?\s*[:=]\s*["'][A-Za-z0-9_\-/+]{24,}["']/i],
];
const ownSecrets = (): string[] => {
  try {
    return Object.values(readSecrets(secretsPath(root))).filter((v): v is string => typeof v === "string" && v.length >= 16);
  } catch {
    return []; // no readable state/secrets.env (CI, a fresh clone): only the patterns above apply
  }
};
const own = ownSecrets();
const leaks: string[] = [];
for (const f of staged) {
  if (/(^|\/)\.env|\.map$/.test(f.path)) leaks.push(`${f.path}: forbidden file`);
  if (mnemonicRun(f.text.toLowerCase())) leaks.push(`${f.path}: 12+ BIP39 words in a row`);
  for (const [label, re] of patterns) if (re.test(f.text)) leaks.push(`${f.path}: ${label}`);
  if (own.some((v) => f.text.includes(v))) leaks.push(`${f.path}: a value from state/secrets.env`);
}
add("secrets", "No secrets in the packed files", leaks.length === 0, leaks.length ? leaks.join("; ") : `${staged.length} files scanned; local secret values compared: ${own.length}`);

// 6. Privacy page, live, in both languages.
if (args.includes("--offline")) {
  add("privacy", "Privacy page is live (EN + BM)", "skip", "--offline");
} else {
  const pages = [
    [origin + toml.web.privacy_path, en["privacy.title"]],
    [`${origin}/ms${toml.web.privacy_path}`, ms["privacy.title"]],
  ] as const;
  const seen = await Promise.all(
    pages.map(async ([url, title]) => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        return { url, ok: res.status === 200 && (await res.text()).includes(title), status: res.status };
      } catch {
        return { url, ok: false, status: 0 };
      }
    }),
  );
  add("privacy", "Privacy page is live (EN + BM)", seen.every((s) => s.ok), seen.map((s) => `${s.url} ${s.status}`).join("; "));
}

// The package itself, when given: the EHPK magic and its hash for the record.
let ehpkLine = "";
if (ehpk) {
  const bytes = readFileSync(ehpk);
  const ok = bytes.subarray(0, 4).toString("latin1") === "EHPK";
  const sha = createHash("sha256").update(bytes).digest("hex");
  add("package", "The .ehpk is an EHPK archive", ok, `${bytes.length} bytes, sha256 ${sha.slice(0, 16)}…`);
  ehpkLine = `Package: \`lunas.ehpk\` ${bytes.length} bytes, sha256 \`${sha}\` (version ${app.version}; built by \`scripts/evenhub.sh pack\`, not committed).`;
}

for (const r of results) console.info(`${r.status.padEnd(4)}  ${r.id.padEnd(11)} ${r.detail}`);
const count = (st: Result["status"]): number => results.filter((r) => r.status === st).length;
const failed = count("FAIL");
console.info(`check-review: ${count("PASS")} of ${results.length} passed${count("SKIP") ? `, ${count("SKIP")} skipped` : ""}${failed ? `, ${failed} FAILED` : ""}`);

if (args.includes("--write")) {
  if (results.some((r) => r.status === "SKIP")) {
    console.error("check-review: --write needs every check run (drop --offline)");
    process.exit(1);
  }
  writeBlock("H9", [
    "<!-- H9:start (generated by scripts/check-review.ts; do not edit by hand) -->",
    "## H9: Even Hub reviewer checklist without hardware",
    "",
    `Checked ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC on the folder packed into the \`.ehpk\`. First run and exit use the real lens controller with an empty store and a stand-in server.`,
    "",
    "| Check | Result | Detail |",
    "|---|---|---|",
    ...results.map((r) => `| ${r.check} | ${r.status} | ${r.detail.replace(/\|/g, "\\|")} |`),
    ...(ehpkLine ? ["", ehpkLine] : []),
    "<!-- H9:end -->",
  ]);
}
process.exit(failed ? 1 : 0);
