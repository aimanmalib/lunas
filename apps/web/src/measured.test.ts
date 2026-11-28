import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { block, parseBlock, proofCard, tables } from "./measured.js";

// Frozen fixture in the shape the measuring scripts write; the real file is only checked for shape.
const MD = `# Measured
<!-- H2:start (generated) -->
## H2
Measured 2026-11-26 16:17 UTC · signer \`demo\`.

| Runs | PAID | p50 | p90 | min | max | Threshold |
|---|---|---|---|---|---|---|
| 5 | 5/5 | 2.6 s | 2.7 s | 0.9 s | 3.0 s | ≥ 29/30 |

| # | Result | Seconds | Transaction |
|---|---|---|---|
| 1 | PAID | 2.7 | [4b89…](https://testnet.tonviewer.com/transaction/4b89) |
| 2 | PAID | 3.0 | [f95d…](https://testnet.tonviewer.com/transaction/f95d) |
| 3 | PAID | 1.3 | [d911…](https://testnet.tonviewer.com/transaction/d911) |
| 4 | PAID | 1.0 | [e8d5…](https://testnet.tonviewer.com/transaction/e8d5) |
| 5 | SHORT | 0.9 | [2755…](https://testnet.tonviewer.com/transaction/2755) |
<!-- H2:end -->
<!-- gw:start -->
Measured 2026-11-26 20:00 UTC.

| # | Result | Seconds | Transaction | Code |
|---|---|---|---|---|
| 1 | PAID | 7.2 | [f96e<b>](https://testnet.tonviewer.com/transaction/f96e) | \`LMJD\` |
| 2 | PAID | 3.1 | [not a link | \`9EDZ\` |
<!-- gw:end -->
`;

const T: Record<string, string> = {
  "web.proof_col_n": "#",
  "web.proof_col_result": "Result",
  "web.proof_col_s": "Seconds",
  "web.proof_col_tx": "Transaction",
  "web.proof_paid": "PAID",
  "web.proof_runs": "Payments",
  "web.proof_p50": "Median",
  "web.proof_max": "Slowest",
  "web.proof_one": "Payment {n}",
  "web.proof_show": "All {n} transactions",
  "web.proof_when": "Measured {when}",
  "x_title": "Demo & wallet",
  "x_note": "Timed from send.",
};

describe("measured.md proof", () => {
  it("finds blocks and tables", () => {
    expect(block(MD, "nope")).toBeUndefined();
    const t = tables(block(MD, "H2") ?? "");
    expect(t).toHaveLength(2);
    expect(t[0]?.[0]?.["p50"]).toBe("2.6 s");
    expect(t[1]).toHaveLength(5);
  });

  it("parses the date, summary and only well-formed https links", () => {
    const h2 = parseBlock(block(MD, "H2") ?? "");
    expect(h2.when).toBe("2026-11-26 16:17 UTC");
    expect(h2.summary?.["max"]).toBe("3.0 s");
    expect(h2.txs.map((x) => x.n)).toEqual(["1", "2", "3", "4", "5"]);
    const gw = parseBlock(block(MD, "gw") ?? "");
    expect(gw.summary).toBeUndefined();
    expect(gw.txs).toHaveLength(1);
  });

  it("counts PAID from the rows, quotes the summary, folds long lists and escapes", () => {
    const html = proofCard(MD, "H2", "x", T);
    expect(html).toContain("<dt>PAID</dt><dd>4/5</dd>");
    expect(html).toContain("<dt>Median</dt><dd>2.6 s</dd>");
    expect(html).toContain("<summary>All 5 transactions</summary>");
    expect(html).toContain("Demo &amp; wallet");
    const gw = proofCard(MD, "gw", "x", T);
    expect(gw).toContain("<dt>Payment 1</dt><dd>7.2 s</dd>");
    expect(gw).toContain("f96e&lt;b&gt;");
    expect(gw).not.toContain("<details");
  });

  it("fails the build on a missing block or locale key", () => {
    expect(() => proofCard(MD, "nope", "x", T)).toThrow(/block nope/);
    expect(() => proofCard(MD, "H2", "y", T)).toThrow(/y_title/);
  });

  it("reads the repo's measured.md (shape only)", () => {
    const md = readFileSync(new URL("../../../docs/measured.md", import.meta.url), "utf8");
    for (const name of ["H2", "gram-wallet-web", "ton-connect"]) {
      const b = parseBlock(block(md, name) ?? "");
      expect(b.when).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);
      expect(b.txs.length).toBeGreaterThan(0);
      for (const x of b.txs) expect(x.url).toMatch(/^https:\/\/testnet\.tonviewer\.com\//);
    }
  });
});
