// The demo video (video/filem.json numbers, video/skrip.json narration) says only what docs/measured.md records, and none of the
// wording PRAHANTAR §8 rules out. Re-measuring changes measured.md; this test then fails until the film is rebuilt to match.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const measured = read("docs/measured.md");
const film = JSON.parse(read("video/filem.json")) as { teks: Record<string, string> };
const script = JSON.parse(read("video/skrip.json")) as { baris: { id: string; sari: string; baca?: string }[] };
const line = (id: string): string => script.baris.find((b) => b.id === id)?.sari ?? "";

function section(heading: string): string {
  const start = measured.indexOf(heading);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const next = measured.indexOf("\n## ", start + heading.length);
  return measured.slice(start, next === -1 ? undefined : next);
}

describe("demo video numbers come from docs/measured.md", () => {
  it("H2 runs, PAID count, median and p90", () => {
    const row = /^\| (\d+) \| (\d+)\/(\d+) \| ([\d.]+) s \| ([\d.]+) s \|/m.exec(section("## H2:"));
    expect(row).not.toBeNull();
    const [, runs, paid, , p50, p90] = row as unknown as string[];
    expect(film.teks["bukti_n"]).toBe(`${paid} / ${runs}`);
    // The times hold only while the TON Center testnet index is current (PRAHANTAR J12, the index-lag block): card and voice say so.
    expect(section("## H2:")).toContain("when the TON Center testnet index is current");
    expect(measured).toContain("<!-- index-lag:start");
    expect(film.teks["bukti_p50"]).toBe(`median ${p50} s, p90 ${p90} s, testnet index up to date`);
    expect(line("bukti")).toBe(
      `I ran this ${runs} times on testnet. ${paid} reached PAID. The median was ${p50} seconds, with the testnet index up to date.`,
    );
  });

  it("Gram Wallet runs and the stopwatch payment (code 9EDZ, cut in video/assets.json)", () => {
    const block = section("## Gram Wallet itself");
    const rows = [...block.matchAll(/^\| \d+ \| (\w+) \| ([\d.]+) \| .* \| `(\w+)` \|$/gm)];
    const paid = rows.filter((r) => r[1] === "PAID").length;
    expect(film.teks["bukti_gram"]).toBe(`Paid from Gram Wallet itself: ${paid} of ${rows.length} reached PAID`);
    const shown = rows.find((r) => r[3] === "9EDZ");
    expect(shown?.[2]).toBe(film.teks["jam"]);
    expect(read("video/assets.json")).toContain("9EDZ");
  });

  it("the one TON Connect line on the proof card names the measured signer and count (JB2a block, ADR-0039)", () => {
    const block = section("## TON Connect from a browser wallet");
    const rows = [...block.matchAll(/^\| \d+ \| (\w+) \| ([\d.]+) \| .* \| `(\w+)` \|$/gm)];
    const paid = rows.filter((r) => r[1] === "PAID").length;
    expect(block).toContain("signer `keeper-web`");
    expect(film.teks["bukti_tc"]).toBe(`TON Connect from Keeper Web, testnet account: ${paid} of ${rows.length} reached PAID`);
    expect(read("video/index.tmpl")).toContain("{{bukti_tc}}");
  });

  it("each product footage panel is at least 70 % of the 1920 px frame (PRAHANTAR §7, JB3)", () => {
    const tmpl = read("video/index.tmpl");
    for (const id of ["#dompet-vid", "#lens-vid", "#jumlah-lens", "#masalah-vid"]) {
      const rule = new RegExp(`${id} \\{[^}]*width: (\\d+)px`).exec(tmpl);
      expect(rule, id).not.toBeNull();
      expect(Number(rule?.[1]) / 1920, id).toBeGreaterThanOrEqual(0.7);
    }
  });

  it("the Telegram line on the proof card and the chat panel come from a real chat (telegram block, ADR-0042, ADR-0043)", () => {
    const block = section("## Telegram:");
    const latency = /\| ([\d.]+) s after PAID reached the glasses stream \|/.exec(block);
    expect(latency).not.toBeNull();
    expect(film.teks["bukti_tg"]).toBe(`Telegram receipt ${latency?.[1]} s after PAID, in a real chat`);
    expect(block).toContain("a real Telegram account");
    // The panel shows the capture run's messages with their ids; the receipt wording is the bot's own (locales/en.json).
    const en = JSON.parse(read("locales/en.json")) as Record<string, string>;
    expect(film.teks["tg_paired"]).toBe((en["bot.pair.ok"] ?? "").replace("{shop}", "Kopi Demo"));
    expect(film.teks["tg_receipt"]).toMatch(/^■ PAID 0\.02 test GRAM\nKopi Demo · code \w{4}\n/);
    expect(film.teks["tg_closed"]).toMatch(/^Glasses app closed\. Received 0\.03 test GRAM\.\n■ PAID 0\.03 test GRAM\n/);
    expect(film.teks["tg_receipt_id"]).toMatch(/^message \d+$/);
    expect(read("video/index.tmpl")).toContain("Real chat. Messages as received, long links shortened.");
  });

  it("the failure cases card cites the states block as measured", () => {
    const states = /^(\d+)\/(\d+) cases behaved as specified\.$/m.exec(section("## Payment states"));
    expect(states).not.toBeNull();
    const [, ok, all] = states as unknown as string[];
    expect(read("video/index.tmpl")).toContain(`docs/measured.md, ${ok} of ${all} as specified`);
  });
});

describe("demo video wording", () => {
  const words = [...script.baris.flatMap((b) => [b.sari, b.baca ?? ""]), ...Object.values(film.teks)].join("\n");

  it("makes no originality claim and names no competitor wording (PRAHANTAR §8)", () => {
    expect(words).not.toMatch(/\btill\b|\b(the )?(first|only) (payment|G2|Even|TON|Telegram|wallet|crypto|app)\b|no other (payment )?app/i);
  });

  it("does not say the Gram Wallet payment went through TON Connect (ADR-0026) or show SIMULATED", () => {
    // TON Connect appears once, on the proof card, for the Keeper Web runs; never in the narration, never next to Gram Wallet.
    const card = film.teks["bukti_tc"] ?? "";
    expect(words.replace(card, "")).not.toMatch(/TON Connect|SIMULATED|say amount|mainnet/i);
    expect(card).not.toMatch(/Gram Wallet|SIMULATED|mainnet/i);
    // Telegram may be named since a receipt was recorded in a real chat (ADR-0042); TON Connect and Keeper stay off the narration.
    expect(script.baris.map((b) => `${b.sari} ${b.baca ?? ""}`).join(" ")).not.toMatch(/TON Connect|Keeper/i);
  });

  it("carries the disclosure on the end card", () => {
    expect(film.teks["pendedahan"]).toBe("Unofficial. Testnet only. Narration: AI clone of my own voice. Built with Claude Code.");
  });
});
