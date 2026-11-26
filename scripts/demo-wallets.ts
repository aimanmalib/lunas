// Operator tool for the two testnet demo wallets (PRD §4.9). Prints addresses and balances only, never a mnemonic.
//   npx tsx scripts/demo-wallets.ts init      create missing wallets in state/secrets.env (0600)
//   npx tsx scripts/demo-wallets.ts fund      testnet airdrop through Acton (no captcha, no login), if `acton` is installed
//   npx tsx scripts/demo-wallets.ts balance   addresses + balances from TON Center testnet
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nanoToGram } from "../packages/shared/src/index.js";
import { loadConfig } from "../server/src/config.js";
import { DEMO_ROLES, MNEMONIC_KEY, demoWallet, newMnemonic, testnetAddress } from "../server/src/demo/wallet.js";
import type { DemoRole } from "../server/src/demo/wallet.js";
import { tonCenter } from "../server/src/demo/setup.js";
import { readSecrets, secretsPath, writeSecrets } from "../server/src/secrets.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = secretsPath(root);

async function addresses(): Promise<Record<DemoRole, string>> {
  const s = readSecrets(file);
  const out = {} as Record<DemoRole, string>;
  for (const role of DEMO_ROLES) {
    const m = s[MNEMONIC_KEY[role]];
    if (!m) throw new Error(`no ${role} demo wallet yet: run \`init\` first`);
    out[role] = testnetAddress((await demoWallet(m)).address);
  }
  return out;
}

async function init(): Promise<void> {
  const s = { ...readSecrets(file) };
  for (const role of DEMO_ROLES) if (!s[MNEMONIC_KEY[role]]) s[MNEMONIC_KEY[role]] = await newMnemonic();
  writeSecrets(file, s);
  for (const [role, a] of Object.entries(await addresses())) console.info(`${role}: ${a}`);
}

/** Acton reads wallets from a wallets.toml; we write it 0600 under state/, run the airdrop, and delete it again. */
async function fund(): Promise<void> {
  const acton = process.env["ACTON"] ?? "acton";
  const dir = join(root, "state", "acton");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const s = readSecrets(file);
  const toml: string[] = [];
  for (const role of DEMO_ROLES) {
    const m = s[MNEMONIC_KEY[role]] ?? "";
    toml.push(
      `[wallets.lunas-${role}]`,
      'kind = "v5r1"',
      "workchain = 0",
      `keys = { mnemonic = "${m.trim().split(/\s+/).join(" ")}" }`,
      "",
      `[wallets.lunas-${role}.expected]`,
      `address-testnet = "${testnetAddress((await demoWallet(m)).address)}"`,
      "",
    );
  }
  writeFileSync(join(dir, "wallets.toml"), toml.join("\n"), { mode: 0o600 });
  writeFileSync(join(dir, "Acton.toml"), '[package]\nname = "lunas-demo-wallets"\nversion = "0.1.0"\ndescription = "Lunas testnet demo wallets"\n', { mode: 0o600 });
  try {
    for (const role of DEMO_ROLES) {
      const r = spawnSync(acton, ["wallet", "airdrop", `lunas-${role}`, "--net", "testnet", "--json", "--project-root", dir], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 180_000,
      });
      const tail = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-4).join(" | ");
      console.info(`${role}: airdrop rc=${r.status ?? r.error?.message} ${tail}`);
    }
  } finally {
    rmSync(join(dir, "wallets.toml"), { force: true });
  }
}

async function balance(): Promise<void> {
  const cfg = loadConfig(join(root, "config", "lunas.toml"));
  const api = tonCenter(cfg, readSecrets(file)); // shared rate budget: about 1 rps without a key (ADR-0009)
  for (const [role, a] of Object.entries(await addresses())) {
    const b = (await api.get("testnet", "/walletInformation", { address: a, use_v2: "false" })) as { balance?: string; status?: string };
    console.info(`${role}: ${a} ${nanoToGram(BigInt(b.balance ?? "0"))} test GRAM (${b.status ?? "?"})`);
  }
}

const commands: Record<string, () => Promise<void>> = { init, fund, balance };
const run = commands[process.argv[2] ?? ""];
if (!run) {
  console.error("usage: demo-wallets.ts init|fund|balance");
  process.exit(2);
}
await run();
