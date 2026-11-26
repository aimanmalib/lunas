import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillHtml, includePartials } from "./locale-html.js";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const fill = { lang: "ms", origin: "https://o.test/" };

describe("fillHtml", () => {
  it("fills markers, escapes values and fails on an unknown key", () => {
    expect(fillHtml('<p title="{{a}}">{{a}}</p><html lang="{{lang}}">{{origin}}/x', { a: '"<b>&' }, fill)).toBe(
      '<p title="&quot;&lt;b&gt;&amp;">&quot;&lt;b&gt;&amp;</p><html lang="ms">https://o.test/x',
    );
    expect(() => fillHtml("{{nope}}", {}, fill)).toThrow(/missing nope/);
  });

  it("puts build values (escaped) and trusted markup (as is), and fails on missing markup", () => {
    const out = fillHtml("{{build.x}}|{{{build.svg}}}", {}, { ...fill, vars: { "build.x": "a<b" }, raw: { "build.svg": "<svg/>" } });
    expect(out).toBe("a&lt;b|<svg/>");
    expect(() => fillHtml("{{{build.svg}}}", {}, fill)).toThrow(/missing raw build.svg/);
  });

  it("includes partials by name", () => {
    expect(includePartials("<head>\n  <!--#head-->\n</head>", (n) => `[${n}]\n`)).toBe("<head>\n[head]\n</head>");
  });

  it("every marker in every page template exists in both locales", () => {
    const partial = (n: string): string => read(`../partials/${n}.html`);
    const vars = { "build.sim_command": "npx sim", "page.alt_href": "/x" };
    const raw = Object.fromEntries(
      ["qr_g2", "shot_paid", "shot_pick", "shot_waiting", "proof_demo", "proof_gram", "video"].map((k) => [`build.${k}`, "<x/>"]),
    );
    for (const page of ["index", "privacy", "terms", "pay"]) {
      const html = includePartials(read(`../${page}.html`), partial);
      expect(html, page).not.toMatch(/<!--#/);
      for (const lang of ["en", "ms"]) {
        const messages = JSON.parse(read(`../../../locales/${lang}.json`)) as Record<string, string>;
        expect(fillHtml(html, messages, { lang, origin: "https://o.test", vars, raw }), `${page} ${lang}`).not.toMatch(/\{\{/);
      }
    }
  });
});
