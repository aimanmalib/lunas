// Built pages on the one public origin (PRD §4.1): apps/web/dist at `/`, the glasses app (apps/g2/dist) at `/g2/`, and the
// TON Connect manifest built from config + locales. A missing build directory is skipped, so API tests and a bare
// `node server/dist/main.js` still start; the hosted image always carries both builds.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { LunasConfig } from "../config.js";

export interface PageRoots {
  /** apps/web/dist: landing (`/`, `/ms/`), the pay page shell (`pay.html` for `/p/<shop>`), privacy and terms (EN + BM). */
  readonly web: string;
  /** apps/g2/dist: the glasses app, its phone side inside the Even app, and the browser preview (`preview.html`). */
  readonly g2: string;
  /** App name shown by wallets on the connect screen (locales/en.json `app.name`). */
  readonly appName: string;
}

export interface TonConnectManifest {
  readonly url: string;
  readonly name: string;
  readonly iconUrl: string;
  readonly termsOfUseUrl: string;
  readonly privacyPolicyUrl: string;
}

export function tonConnectManifest(config: LunasConfig, appName: string): TonConnectManifest {
  const origin = config.links.public_origin.replace(/\/+$/, "");
  return {
    url: origin,
    name: appName,
    iconUrl: origin + config.web.icon_path,
    termsOfUseUrl: origin + config.web.terms_path,
    privacyPolicyUrl: origin + config.web.privacy_path,
  };
}

/** Page Content-Security-Policy (PRD §4.15): own origin plus the sources listed in config `[web.csp]` (ADR-0022). */
export function pageCsp(config: LunasConfig): string {
  const c = config.web.csp;
  const list = (extra: readonly string[]): string => ["'self'", ...extra].join(" ");
  return [
    "default-src 'self'",
    `script-src ${list(c.script_src)}`,
    // TON Connect UI and the Telegram script set inline styles at run time.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list(c.img_src)}`,
    `connect-src ${list(c.connect_src)}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${list(c.frame_ancestors)}`,
  ].join("; ");
}

/** Same headers on every page response. */
function pageHeaders(config: LunasConfig) {
  const csp = pageCsp(config);
  return (reply: FastifyReply, path: string): void => {
    void reply
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "strict-origin-when-cross-origin")
      .header("Content-Security-Policy", csp);
    const hashed = /[/\\]assets[/\\]/.test(path);
    void reply.header(
      "Cache-Control",
      hashed ? `public, max-age=${config.web.asset_max_age_s}, immutable` : `no-cache, max-age=${config.web.html_max_age_s}`,
    );
  };
}

export async function pages(app: FastifyInstance, config: LunasConfig, roots: PageRoots): Promise<void> {
  const manifest = tonConnectManifest(config, roots.appName);
  app.get("/tonconnect-manifest.json", (_req, reply) => {
    void reply.header("Cache-Control", `no-cache, max-age=${config.web.html_max_age_s}`).send(manifest);
  });
  const headers = pageHeaders(config);
  const g2 = existsSync(roots.g2);
  if (g2) {
    await app.register(fastifyStatic, { root: roots.g2, prefix: "/g2/", decorateReply: false, cacheControl: false, setHeaders: headers });
    app.get("/g2", (_req, reply) => reply.redirect("/g2/", 301));
  }
  // Pages behind clean paths: one HTML file each, read once at start (the image is immutable; a deploy restarts the server).
  const served: Record<string, string> = {
    "/p/:id": join(roots.web, "pay.html"),
    "/privacy": join(roots.web, "privacy.html"),
    "/terms": join(roots.web, "terms.html"),
    "/ms/privacy": join(roots.web, "ms", "privacy.html"),
    "/ms/terms": join(roots.web, "ms", "terms.html"),
    "/preview/": join(roots.g2, "preview.html"),
    "/preview/:id": join(roots.g2, "preview.html"),
  };
  for (const [route, file] of Object.entries(served)) {
    if (!existsSync(file)) continue;
    const html = readFileSync(file);
    app.get(route, (_req, reply) => {
      headers(reply, file);
      void reply.type("text/html; charset=utf-8").send(html);
    });
  }
  if (existsSync(join(roots.g2, "preview.html"))) app.get("/preview", (_req, reply) => reply.redirect("/preview/", 301));
  if (existsSync(roots.web)) {
    await app.register(fastifyStatic, { root: roots.web, prefix: "/", redirect: true, decorateReply: false, cacheControl: false, setHeaders: headers });
  }
}
