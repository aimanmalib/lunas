// Operator notes (PRD §4.20, ADR-0011). The owner replies to a Telegram bot; the portal stores replies as notes.
// Only notes whose title starts with exactly "lunas " and that were created at or after a FIXED watermark count.

export const OWNER_NOTE_PREFIX = "lunas ";
/** Fixed, not "first run": a late first run must not skip earlier valid notes (R11). */
export const OWNER_NOTE_WATERMARK = "2026-11-17T17:00:00Z";

export const NOTE_KINDS = [
  "beza",
  "jawab",
  "dompet",
  "kickoff",
  "nama",
  "ok",
  "video",
  "finalis",
  "henti",
  "hantar",
] as const;
export type NoteKind = (typeof NOTE_KINDS)[number] | "lain";

export interface OwnerNote {
  readonly id: string;
  /** ISO 8601 UTC. */
  readonly created: string;
  readonly kind: NoteKind;
  /** Title text after the command word, trimmed. */
  readonly arg: string;
  readonly title: string;
  readonly body: string;
}

function toMillis(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function noteList(store: unknown): unknown[] {
  if (Array.isArray(store)) return store;
  if (store !== null && typeof store === "object" && Array.isArray((store as { notes?: unknown }).notes)) {
    return (store as { notes: unknown[] }).notes;
  }
  throw new Error("notes store must be a list or an object with a notes list");
}

export function classify(title: string): { kind: NoteKind; arg: string } {
  const rest = title.slice(OWNER_NOTE_PREFIX.length).trim();
  const space = rest.search(/\s/);
  const word = (space < 0 ? rest : rest.slice(0, space)).toLowerCase();
  const arg = space < 0 ? "" : rest.slice(space).trim();
  const known = (NOTE_KINDS as readonly string[]).includes(word);
  return known ? { kind: word as NoteKind, arg } : { kind: "lain", arg: rest };
}

/** Filters a parsed notes store down to owner notes for this project, oldest first. Other notes are never returned. */
export function ownerNotes(store: unknown, watermark: string = OWNER_NOTE_WATERMARK): OwnerNote[] {
  const since = Date.parse(watermark);
  if (!Number.isFinite(since)) throw new Error("watermark is not a valid date");
  const out: { at: number; note: OwnerNote }[] = [];
  for (const item of noteList(store)) {
    if (item === null || typeof item !== "object") continue;
    const n = item as Record<string, unknown>;
    const title = typeof n["title"] === "string" ? n["title"] : "";
    if (!title.startsWith(OWNER_NOTE_PREFIX)) continue;
    const at = toMillis(n["created"]);
    if (at === undefined || at < since) continue;
    const { kind, arg } = classify(title);
    out.push({
      at,
      note: {
        id: String(n["id"] ?? ""),
        created: new Date(at).toISOString(),
        kind,
        arg,
        title,
        body: typeof n["body"] === "string" ? n["body"] : "",
      },
    });
  }
  return out.sort((a, b) => a.at - b.at).map((x) => x.note);
}
