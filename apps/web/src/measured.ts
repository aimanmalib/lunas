// Proof block for the landing (PRAHANTAR J6): read docs/measured.md at build time, so the page never quotes a number that
// the measuring scripts did not write. Pure functions; the build passes the file text and the locale in.
import { escape, type Messages } from "./locale-html.js";

export interface Tx {
  readonly n: string;
  readonly result: string;
  readonly seconds: string;
  readonly label: string;
  readonly url: string;
}

export interface Block {
  /** "2026-11-26 16:17 UTC" from the block's "Measured …" line. */
  readonly when: string;
  /** Header → cell of the summary table (the one with a `Runs` column), when the block has one. */
  readonly summary?: Readonly<Record<string, string>>;
  readonly txs: readonly Tx[];
}

/** The text between `<!-- <name>:start` and `<!-- <name>:end -->`, or undefined when the block is missing. */
export function block(md: string, name: string): string | undefined {
  const start = md.indexOf(`<!-- ${name}:start`);
  const end = md.indexOf(`<!-- ${name}:end -->`);
  return start < 0 || end < start ? undefined : md.slice(start, end);
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

/** Every markdown table in the text, as rows keyed by header. */
export function tables(text: string): Record<string, string>[][] {
  const out: Record<string, string>[][] = [];
  const lines = text.split("\n");
  for (let i = 0; i + 1 < lines.length; i++) {
    const head = lines[i] ?? "";
    if (!head.trim().startsWith("|") || !/^\s*\|[\s|:-]+\|\s*$/.test(lines[i + 1] ?? "")) continue;
    const keys = cells(head);
    const rows: Record<string, string>[] = [];
    let j = i + 2;
    for (; j < lines.length && (lines[j] ?? "").trim().startsWith("|"); j++) {
      const row = cells(lines[j] ?? "");
      rows.push(Object.fromEntries(keys.map((k, x) => [k, row[x] ?? ""])));
    }
    out.push(rows);
    i = j - 1;
  }
  return out;
}

const LINK = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/;

export function parseBlock(text: string): Block {
  const when = /Measured (\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC)/.exec(text)?.[1] ?? "";
  const all = tables(text);
  const summary = all.find((t) => t[0] && "Runs" in t[0])?.[0];
  const txs: Tx[] = [];
  for (const row of all.flat()) {
    const link = LINK.exec(row["Transaction"] ?? "");
    if (!link?.[1] || !link[2]) continue;
    txs.push({ n: row["#"] ?? "", result: row["Result"] ?? "", seconds: row["Seconds"] ?? "", label: link[1], url: link[2] });
  }
  return summary ? { when, summary, txs } : { when, txs };
}

/** `{name}` slots in a locale string (plain text; escape at output). */
const slot = (s: string, v: Readonly<Record<string, string>>): string =>
  s.replace(/\{([a-z0-9_]+)\}/g, (m, k: string) => v[k] ?? m);

const need = (t: Messages, key: string): string => {
  const v = t[key];
  if (v === undefined) throw new Error(`measured: locale key ${key} is missing`);
  return v;
};

function receipt(rows: readonly (readonly [string, string])[]): string {
  const li = rows.map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join("");
  return `<dl class="rcpt">${li}</dl>`;
}

function txTable(txs: readonly Tx[], t: Messages): string {
  const head = ["web.proof_col_n", "web.proof_col_result", "web.proof_col_s", "web.proof_col_tx"]
    .map((k) => `<th scope="col">${escape(need(t, k))}</th>`)
    .join("");
  const body = txs
    .map(
      (x) =>
        `<tr><td>${escape(x.n)}</td><td>${escape(x.result)}</td><td>${escape(x.seconds)}</td>` +
        `<td><a href="${escape(x.url)}" rel="noopener">${escape(x.label)}</a></td></tr>`,
    )
    .join("");
  return `<table class="txs"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** One proof card: title, what was timed, the receipt of results, the transactions. Fails the build on a missing block. */
export function proofCard(md: string, name: string, prefix: string, t: Messages): string {
  const raw = block(md, name);
  if (raw === undefined) throw new Error(`measured: block ${name} is missing from docs/measured.md`);
  const b = parseBlock(raw);
  if (b.txs.length === 0) throw new Error(`measured: block ${name} has no transactions`);
  const paid = b.txs.filter((x) => x.result === "PAID").length;
  const rows: [string, string][] = [[need(t, "web.proof_paid"), `${paid}/${b.txs.length}`]];
  if (b.summary) {
    rows.unshift([need(t, "web.proof_runs"), b.summary["Runs"] ?? ""]);
    rows.push([need(t, "web.proof_p50"), b.summary["p50"] ?? ""], [need(t, "web.proof_max"), b.summary["max"] ?? ""]);
  } else {
    rows.push(...b.txs.map((x): [string, string] => [slot(need(t, "web.proof_one"), { n: x.n }), `${x.seconds} s`]));
  }
  const table = txTable(b.txs, t);
  const list =
    b.txs.length > 4
      ? `<details class="txs__more"><summary>${escape(slot(need(t, "web.proof_show"), { n: String(b.txs.length) }))}</summary>${table}</details>`
      : table;
  return (
    `<article class="proof__card"><h3>${escape(need(t, `${prefix}_title`))}</h3>` +
    `<p class="proof__when">${escape(slot(need(t, "web.proof_when"), { when: b.when }))}</p>` +
    receipt(rows) +
    `<p class="proof__note">${escape(need(t, `${prefix}_note`))}</p>${list}</article>`
  );
}
