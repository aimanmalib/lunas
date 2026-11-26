// Operator tool for the live bot (PRD §4.6, P3b). The token is read from state/secrets.env and never printed.
//   npx tsx scripts/tg-setup.ts secret   add TELEGRAM_WEBHOOK_SECRET (random) to state/secrets.env if missing
//   npx tsx scripts/tg-setup.ts apply    setWebhook + setMyCommands (default + ms) + menu button, then print the webhook info
//   npx tsx scripts/tg-setup.ts info     getWebhookInfo: url, pending updates, last error (no secrets in it)
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../server/src/config.js";
import { readSecrets, secretsPath, writeSecrets } from "../server/src/secrets.js";
import { setupCalls } from "../server/src/tg/setup.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = secretsPath(root);
const config = loadConfig(join(root, "config", "lunas.toml"));
const locale = (l: string): Record<string, string> =>
  JSON.parse(readFileSync(join(root, "locales", `${l}.json`), "utf8")) as Record<string, string>;

function token(): string {
  const t = readSecrets(file)["TELEGRAM_BOT_TOKEN"];
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not in state/secrets.env");
  return t;
}

async function call(method: string, body: object = {}): Promise<unknown> {
  const t = token();
  try {
    const res = await fetch(`${config.telegram.api_root}/bot${t}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.telegram.send_timeout_s * 1000),
    });
    const json = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
    if (!json.ok) throw new Error(`${method}: ${json.description ?? res.status}`);
    return json.result;
  } catch (e) {
    // Never let the token reach the terminal through an error message: the original error (its cause) is dropped on purpose.
    // eslint-disable-next-line preserve-caught-error
    throw new Error((e instanceof Error ? e.message : String(e)).split(t).join("<token>"));
  }
}

async function info(): Promise<void> {
  const me = (await call("getMe")) as { username?: string };
  console.info(`bot @${me.username ?? "?"}`);
  const r = (await call("getWebhookInfo")) as Record<string, unknown>;
  const pick = ["url", "pending_update_count", "last_error_date", "last_error_message", "allowed_updates", "max_connections"];
  console.info(JSON.stringify(Object.fromEntries(pick.filter((k) => k in r).map((k) => [k, r[k]]))));
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === "secret") {
    const s = readSecrets(file);
    if (s["TELEGRAM_WEBHOOK_SECRET"]) return console.info("TELEGRAM_WEBHOOK_SECRET already set");
    writeSecrets(file, { ...s, TELEGRAM_WEBHOOK_SECRET: randomBytes(32).toString("hex") });
    return console.info("TELEGRAM_WEBHOOK_SECRET written");
  }
  if (cmd === "apply") {
    const secret = readSecrets(file)["TELEGRAM_WEBHOOK_SECRET"];
    if (!secret) throw new Error("run `secret` first");
    for (const c of setupCalls(config, { en: locale("en"), ms: locale("ms") }, secret)) {
      await call(c.method, c.body);
      console.info(`${c.method} ok${c.note ? ` (${c.note})` : ""}`);
    }
    return info();
  }
  if (cmd === "info") return info();
  console.error("use: tg-setup.ts secret|apply|info");
  process.exitCode = 2;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "failed");
  process.exitCode = 1;
});
