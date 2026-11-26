import { describe, expect, it } from "vitest";
import { OWNER_NOTE_WATERMARK, classify, ownerNotes } from "./notes.js";

// Toy notes, dated around 20 Nov 2026. Never real portal data.
const ms = (iso: string) => Date.parse(iso);
const store = {
  notes: [
    { id: "a", title: "lunas dompet ada", body: "", created: ms("2026-11-20T09:00:00Z") },
    { id: "b", title: "lunas ok", body: "looks good", created: ms("2026-11-20T08:00:00Z") },
    { id: "c", title: "lunas nama Lunas Pay", body: "", created: "2026-11-20T10:00:00Z" },
    { id: "d", title: "lunas tolong tukar warna", body: "x", created: ms("2026-11-20T11:00:00Z") },
    { id: "early", title: "lunas henti", body: "", created: ms("2026-11-17T16:59:59Z") },
    { id: "edge", title: "lunas finalis", body: "", created: ms(OWNER_NOTE_WATERMARK) },
    { id: "other", title: "kedai stok", body: "not ours", created: ms("2026-11-20T09:00:00Z") },
    { id: "glued", title: "lunasx hantar", body: "", created: ms("2026-11-20T09:00:00Z") },
    { id: "caps", title: "Lunas hantar", body: "", created: ms("2026-11-20T09:00:00Z") },
    { id: "bare", title: "lunas", body: "", created: ms("2026-11-20T09:00:00Z") },
    { id: "nodate", title: "lunas ok", body: "" },
    null,
  ],
};

describe("owner notes", () => {
  it("keeps only exact 'lunas ' titles at or after the fixed watermark, oldest first", () => {
    expect(ownerNotes(store).map((n) => n.id)).toEqual(["edge", "b", "a", "c", "d"]);
  });

  it("uses the fixed watermark 2026-11-17T17:00:00Z (ADR-0011)", () => {
    expect(OWNER_NOTE_WATERMARK).toBe("2026-11-17T17:00:00Z");
  });

  it("classifies commands and keeps their argument", () => {
    const byId = Object.fromEntries(ownerNotes(store).map((n) => [n.id, n]));
    expect(byId["a"]).toMatchObject({ kind: "dompet", arg: "ada" });
    expect(byId["b"]).toMatchObject({ kind: "ok", arg: "", body: "looks good", created: "2026-11-20T08:00:00.000Z" });
    expect(byId["c"]).toMatchObject({ kind: "nama", arg: "Lunas Pay" });
    expect(byId["d"]).toMatchObject({ kind: "lain", arg: "tolong tukar warna" });
    expect(classify("lunas hantar https://example.test/buidl/1")).toEqual({
      kind: "hantar",
      arg: "https://example.test/buidl/1",
    });
  });

  it("accepts a bare list and rejects other shapes", () => {
    expect(ownerNotes(store.notes)).toHaveLength(5);
    expect(() => ownerNotes({ items: [] })).toThrow();
  });
});
