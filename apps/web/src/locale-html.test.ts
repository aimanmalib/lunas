import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillHtml } from "./locale-html.js";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

describe("fillHtml", () => {
  it("fills markers, escapes values and fails on an unknown key", () => {
    expect(fillHtml('<p title="{{a}}">{{a}}</p><html lang="{{lang}}">{{origin}}/x', { a: '"<b>&' }, "ms", "https://o.test/")).toBe(
      '<p title="&quot;&lt;b&gt;&amp;">&quot;&lt;b&gt;&amp;</p><html lang="ms">https://o.test/x',
    );
    expect(() => fillHtml("{{nope}}", {}, "en", "https://o.test")).toThrow(/missing nope/);
  });

  it("every marker in the landing exists in both locales", () => {
    const html = read("../index.html");
    for (const lang of ["en", "ms"]) {
      const messages = JSON.parse(read(`../../../locales/${lang}.json`)) as Record<string, string>;
      const out = fillHtml(html, messages, lang, "https://o.test");
      expect(out).not.toMatch(/\{\{/);
    }
  });
});
