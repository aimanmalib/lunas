// Fills `{{key}}` markers in a built HTML page from one locale (house rule 1: words live in locales/, not in code).
// Values are HTML-escaped; an unknown key fails the build instead of shipping a raw marker.
export type Messages = Readonly<Record<string, string>>;

const escape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function fillHtml(html: string, messages: Messages, lang: string, origin: string): string {
  return html.replace(/\{\{([a-z0-9_.]+)\}\}/g, (_m, key: string) => {
    if (key === "lang") return lang;
    if (key === "origin") return escape(origin.replace(/\/+$/, ""));
    const v = messages[key];
    if (v === undefined) throw new Error(`locale ${lang}: missing ${key}`);
    return escape(v);
  });
}
