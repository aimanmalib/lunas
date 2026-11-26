// SQLite schema (PRD §4.11). One file, WAL, no ORM (ADR-0001). Amounts are decimal strings of nanograms; times are ms since epoch.
// Only public data and hashes are kept: shop name, public address, public transaction data, a hash of each device token.
import Database from "better-sqlite3";

export type Db = Database.Database;

export const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS shops (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  mode             TEXT NOT NULL CHECK (mode IN ('demo', 'testnet', 'watch')),
  network          TEXT NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  address          TEXT NOT NULL,
  address_verified INTEGER NOT NULL DEFAULT 0,
  locale           TEXT NOT NULL DEFAULT 'en',
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shops_address ON shops (address, network);

CREATE TABLE IF NOT EXISTS devices (
  id           TEXT PRIMARY KEY,
  shop_id      TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  stream_hash  TEXT NOT NULL UNIQUE,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS presets (
  id           INTEGER PRIMARY KEY,
  shop_id      TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  label_key    TEXT,
  label        TEXT,
  amount_nano  TEXT NOT NULL,
  position     INTEGER NOT NULL,
  last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS charges (
  id            TEXT PRIMARY KEY,
  shop_id       TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  code          TEXT NOT NULL,
  address       TEXT NOT NULL,
  network       TEXT NOT NULL,
  amount_nano   TEXT NOT NULL,
  received_nano TEXT NOT NULL DEFAULT '0',
  status        TEXT NOT NULL CHECK (status IN ('open', 'paid', 'expired', 'cancelled')),
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  closed_at     INTEGER,
  sent_hash     TEXT
);
-- PRD §4.7: a code is unique among OPEN charges on the same address (demo shops share one); one open charge per shop.
CREATE UNIQUE INDEX IF NOT EXISTS charges_open_code ON charges (address, network, code) WHERE status = 'open';
CREATE UNIQUE INDEX IF NOT EXISTS charges_open_shop ON charges (shop_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS charges_lookup ON charges (address, network, code);

CREATE TABLE IF NOT EXISTS payments (
  hash        TEXT PRIMARY KEY,
  network     TEXT NOT NULL,
  address     TEXT NOT NULL,
  from_addr   TEXT NOT NULL,
  amount_nano TEXT NOT NULL,
  comment     TEXT,
  kind        TEXT NOT NULL,
  charge_id   TEXT REFERENCES charges (id) ON DELETE SET NULL,
  at          INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tg_links (
  shop_id    TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  chat_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (shop_id, chat_id)
);

CREATE TABLE IF NOT EXISTS pair_codes (
  code       TEXT PRIMARY KEY,
  shop_id    TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id      INTEGER PRIMARY KEY,
  shop_id TEXT REFERENCES shops (id) ON DELETE CASCADE,
  kind    TEXT NOT NULL,
  data    TEXT NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_shop ON events (shop_id, at);
`;

/** Opens (and creates) the database. `:memory:` for tests. Additive schema only: no table is ever rebuilt. */
export function openDb(path: string): Db {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
  return db;
}
