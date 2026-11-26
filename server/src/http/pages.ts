// Built pages on the one public origin (PRD §4.1): apps/web/dist at `/`, the glasses app (apps/g2/dist) at `/g2/`, and the
// TON Connect manifest built from config + locales. A missing build directory is skipped, so API tests and a bare
// `node server/dist/main.js` still start; the hosted image always carries both builds.
import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { LunasConfig } from "../config.js";

export interface PageRoots {
  /** apps/web/dist: landing and, from the pages slice, /p/, /preview/, /privacy, /terms. */
  readonly web: string;
  /** apps/g2/dist: the glasses app, also its phone side inside the Even app. */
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

/** Same headers on every page response; the page CSP arrives with the pages slice (PRD §4.15). */
function pageHeaders(config: LunasConfig) {
  return (reply: FastifyReply, path: string): void => {
    void reply.header("X-Content-Type-Options", "nosniff").header("Referrer-Policy", "strict-origin-when-cross-origin");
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
  if (existsSync(roots.web)) {
    await app.register(fastifyStatic, { root: roots.web, prefix: "/", redirect: true, decorateReply: false, cacheControl: false, setHeaders: headers });
  }
}
