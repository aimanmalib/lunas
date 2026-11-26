// Reads the owner's notes (PRD §4.20). Prints only notes for this project; other notes are never shown.
// Usage: npx tsx scripts/notes.ts [--arah dalaman/ARAH.md]   (store path: LUNAS_NOTES, default ~/portal/data/notes.json)
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { OWNER_NOTE_PREFIX, OWNER_NOTE_WATERMARK, ownerNotes } from "../packages/shared/src/index.js";
import type { NoteKind, OwnerNote } from "../packages/shared/src/index.js";

/** What the builder does for each note (PRD §4.20). Internal, Malay, never public. */
const ACTION: Readonly<Record<NoteKind, string>> = {
  beza: "halaman acara berbeza: notify warn dengan kesan; ikut PRD §7",
  jawab: "jawapan penganjur: ikut PRD §7.1",
  dompet: "tentukan H7 (dompet Telegram / apl Gram Wallet / nota had README)",
  kickoff: "tulis dalaman/KICKOFF.md; ikut PRD §7.2",
  nama: "tukar nama (sebelum G2 sahaja)",
  ok: "teks dan video diluluskan (P5a)",
  video: "isi pautan YouTube; tutup Baki KAU video",
  finalis: "kit Demo Day sebelum Rab 2 Dis 20:00 MYT",
  henti: "berhenti: ADR, buang cron LUNAS-JAGA, tiada kerja lanjut",
  hantar: "entri.py status … dihantar --url-projek <pautan> (P6); repo beku",
  lain: "jawab dalam ⭐ PELAN (terima/tolak + sebab)",
};

export function arahMarkdown(notes: readonly OwnerNote[], now: Date): string {
  const rows = notes.map(
    (n) => `| ${n.created} | \`${n.kind}\` | ${n.title.replace(/\|/g, "\\|")} | ${ACTION[n.kind]} |`,
  );
  return [
    "# ARAH — nota pemilik untuk Lunas (dijana; jangan sunting tangan)",
    "",
    `Dijana ${now.toISOString()} oleh \`scripts/notes.ts\`. Penapis: tajuk bermula tepat \`${OWNER_NOTE_PREFIX}\`, dicipta ≥ \`${OWNER_NOTE_WATERMARK}\` (ADR-0011).`,
    "",
    notes.length === 0 ? "Tiada nota pemilik setakat ini. Diam = lalai PRD §6." : "| Dicipta (UTC) | Jenis | Tajuk | Tindakan |",
    ...(notes.length === 0 ? [] : ["|---|---|---|---|", ...rows]),
    "",
  ].join("\n");
}

function main(argv: readonly string[]): void {
  const path = process.env["LUNAS_NOTES"] ?? join(homedir(), "portal", "data", "notes.json");
  const notes = ownerNotes(JSON.parse(readFileSync(path, "utf8")));
  const i = argv.indexOf("--arah");
  if (i >= 0) {
    const out = argv[i + 1];
    if (!out) throw new Error("--arah needs a file path");
    writeFileSync(out, arahMarkdown(notes, new Date()));
  }
  for (const n of notes) console.info(JSON.stringify({ created: n.created, kind: n.kind, title: n.title }));
  console.info(`notes: ${notes.length} owner note(s) since ${OWNER_NOTE_WATERMARK}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
