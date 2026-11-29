// Reads config/lunas.toml (not secret). Values an owner may change live there, not in code (house rule 3).
import { readFileSync } from "node:fs";
import { MENU_ITEMS, gramToNano } from "@lunas/shared";
import { parse } from "smol-toml";
import { z } from "zod";

const gram = z.string().refine((s) => {
  try {
    gramToNano(s);
    return true;
  } catch {
    return false;
  }
}, "must be a decimal GRAM amount like 0.05");
const positiveInt = z.number().int().positive();
// One CSP source: a scheme (`https:`, `data:`) or an https origin. No quotes, spaces or semicolons can reach the header.
const cspSource = z.string().regex(/^(?:[a-z]+:|https:\/\/[a-z0-9.*-]+(?::\d+)?)$/, "a CSP scheme or https origin");
const sitePath = z.string().regex(/^\/[a-z0-9./-]*$/, "a site path starting with /");
const network = z.object({ toncenter: z.url(), toncenter_v2: z.url().optional(), explorer: z.url(), read_only: z.boolean().default(false) });

export const configSchema = z
  .object({
    charge: z.object({
      ttl_s: positiveInt,
      paid_hold_s: positiveInt,
      max_presets: positiveInt,
      settle_grace_s: z.number().int().min(0),
      late_watch_s: z.number().int().min(0),
      chain_clock_slack_s: z.number().int().min(0).max(60),
      max_hold_s: positiveInt,
    }),
    server: z.object({
      port: z.number().int().min(0).max(65535),
      host: z.string().min(1),
      trust_proxy_hops: z.number().int().min(0),
      body_limit_bytes: positiveInt,
      sse_ping_s: positiveInt,
      rate_per_minute_ip: positiveInt,
      rate_per_minute_token: positiveInt,
      devices_per_hour_ip: positiveInt,
    }),
    data: z.object({ demo_retention_days: positiveInt }),
    watcher: z.object({
      poll_ms: positiveInt,
      idle_poll_ms: positiveInt,
      offline_after_s: positiveInt,
      rps_without_key: positiveInt,
      rps_with_key: positiveInt,
      chain: z.enum(["toncenter", "fake"]),
      lookback_s: positiveInt,
      page_size: z.number().int().min(1).max(256),
      backoff_max_s: positiveInt,
      request_timeout_s: positiveInt,
      retries_429: z.number().int().min(0).max(10),
      retry_base_ms: positiveInt,
      index_poll_s: positiveInt,
      index_lag_warn_s: positiveInt,
      fake_index_lag_s: z.number().int().min(0),
      fallback: z.enum(["toncenter-v2", "none"]),
      fallback_max_pages: z.number().int().min(1).max(20),
    }),
    demo: z.object({
      network: z.literal("testnet"),
      min_amount: gram,
      max_amount: gram,
      pays_per_minute_global: positiveInt,
      pays_per_day_per_device: positiveInt,
      pays_per_day_per_ip: positiveInt,
      low_balance_warn: gram,
      sweep_above: gram,
      sweep_keep: gram,
      balance_check_s: positiveInt,
      seqno_wait_s: positiveInt,
      send_retries: z.number().int().min(0).max(5),
      send_retry_base_ms: positiveInt,
      auto_pay_delay_s: positiveInt,
      shop: z.object({
        name: z.string().min(1),
        presets: z.array(z.object({ label_key: z.string().min(1), amount: gram })).min(1),
      }),
    }),
    voice: z.object({
      enabled: z.boolean(),
      model: z.string().min(1),
      max_seconds: positiveInt,
      requests_per_minute_per_device: positiveInt,
      stt_url: z.url(),
      stt_timeout_ms: positiveInt,
      min_speech_rms: z.number().gt(0).lt(1),
      // Voice orders by item name (ADR-0048): off = amounts only, the sidecar keeps its own prompt.
      menu_orders: z.boolean(),
      amount_prompt: z.string().min(1).max(200),
    }),
    // Read by deploy/uptime.sh only (bash); validated here so a typo fails the server tests, not a silent cron.
    uptime: z.object({ lag_warn_s: positiveInt, pay_every_s: positiveInt, pay_warn_s: positiveInt, pay_wait_s: positiveInt, device_max_age_s: positiveInt }),
    networks: z.object({ testnet: network, mainnet: network.extend({ read_only: z.literal(true) }) }),
    lens: z.object({
      marker_s: positiveInt,
      bridge_wait_ms: positiveInt,
      stream_offline_after_s: positiveInt,
      big_type: z.boolean(),
      today_utc_offset_min: z.number().int().min(-720).max(840),
      menu: z.array(z.enum(MENU_ITEMS)).min(1).max(5),
    }),
    links: z.object({ public_origin: z.url(), qr_target: z.enum(["web", "telegram"]), contact_email: z.email() }),
    telegram: z.object({
      bot_username: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{3,31}bot$/i, "a Telegram bot username without @"),
      api_root: z.url(),
      allowed_updates: z.array(z.enum(["message"])).min(1),
      init_data_max_age_s: positiveInt,
      pair_code_ttl_s: positiveInt,
      pair_claims_per_hour_chat: positiveInt,
      send_timeout_s: positiveInt,
      preset_name_max: positiveInt,
    }),
    web: z.object({
      icon_path: sitePath,
      terms_path: sitePath,
      privacy_path: sitePath,
      html_max_age_s: z.number().int().min(0),
      asset_max_age_s: z.number().int().min(0),
      receipt_s: positiveInt,
      csp: z.object({
        script_src: z.array(cspSource),
        connect_src: z.array(cspSource),
        img_src: z.array(cspSource),
        frame_ancestors: z.array(cspSource),
      }),
    }),
  })
  .superRefine((c, ctx) => {
    const min = gramToNano(c.demo.min_amount);
    const max = gramToNano(c.demo.max_amount);
    if (gramToNano(c.demo.sweep_keep) >= gramToNano(c.demo.sweep_above)) {
      ctx.addIssue({ code: "custom", path: ["demo", "sweep_keep"], message: "sweep_keep must be below sweep_above" });
    }
    if (min > max) ctx.addIssue({ code: "custom", path: ["demo", "min_amount"], message: "min_amount is above max_amount" });
    if (c.demo.shop.presets.length > c.charge.max_presets) {
      ctx.addIssue({ code: "custom", path: ["demo", "shop", "presets"], message: "more presets than charge.max_presets" });
    }
    c.demo.shop.presets.forEach((p, i) => {
      const n = gramToNano(p.amount);
      if (n < min || n > max) {
        ctx.addIssue({ code: "custom", path: ["demo", "shop", "presets", i, "amount"], message: "preset outside demo limits" });
      }
    });
  });

export type LunasConfig = z.infer<typeof configSchema>;

export function parseConfig(toml: string): LunasConfig {
  return configSchema.parse(parse(toml));
}

export function loadConfig(path: string): LunasConfig {
  return parseConfig(readFileSync(path, "utf8"));
}

/** Process overrides for local runs and tests (simulator flow, offline demo, late-index screenshots). Only these keys; nothing secret. */
export function withEnv(config: LunasConfig, env: Readonly<Record<string, string | undefined>>): LunasConfig {
  const chain = env["LUNAS_CHAIN"];
  const port = env["LUNAS_PORT"];
  const host = env["LUNAS_HOST"];
  const lag = env["LUNAS_FAKE_INDEX_LAG_S"];
  return configSchema.parse({
    ...config,
    watcher: { ...config.watcher, ...(chain ? { chain } : {}), ...(lag ? { fake_index_lag_s: Number(lag) } : {}) },
    server: { ...config.server, ...(port ? { port: Number(port) } : {}), ...(host ? { host } : {}) },
  });
}
