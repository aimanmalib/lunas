import { describe, expect, it } from "vitest";
import { ownerNotes } from "@lunas/shared";
import { arahMarkdown } from "../../scripts/notes.js";

describe("ARAH.md writer", () => {
  it("lists owner notes with the action to take", () => {
    const notes = ownerNotes([{ id: "1", title: "lunas hantar https://example.test/b|1", body: "", created: Date.parse("2026-11-20T00:00:00Z") }]);
    const md = arahMarkdown(notes, new Date("2026-11-26T00:00:00Z"));
    expect(md).toContain("| 2026-11-20T00:00:00.000Z | `hantar` | lunas hantar https://example.test/b\\|1 |");
    expect(md).toContain("2026-11-17T17:00:00Z");
  });

  it("says so when there are no notes", () => {
    expect(arahMarkdown([], new Date("2026-11-26T00:00:00Z"))).toContain("Tiada nota pemilik");
  });
});
