// Device tokens: random, shown once, stored only as SHA-256. The stream token is separate and read-only, because EventSource
// cannot send headers and a query string may reach access logs.
import { createHash, randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Store } from "../db/store.js";

export const newToken = (): string => randomBytes(32).toString("base64url");
export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

const BEARER = /^Bearer ([A-Za-z0-9_-]{20,100})$/;

export interface Caller {
  readonly deviceId: string;
  readonly shopId: string;
  readonly tokenHash: string;
}

export function bearer(req: FastifyRequest, store: Store): Caller | null {
  const m = BEARER.exec(req.headers.authorization ?? "");
  if (!m?.[1]) return null;
  const tokenHash = hashToken(m[1]);
  const d = store.deviceBy("token_hash", tokenHash);
  return d ? { deviceId: d.id, shopId: d.shopId, tokenHash } : null;
}
