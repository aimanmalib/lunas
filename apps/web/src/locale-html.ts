// Fills a page template at build time (house rule 1: words live in locales/, not in code).
// `{{key}}` = locale text or a build value, HTML-escaped; `{{{key}}}` = trusted build markup (the QR SVG), inserted as is;
// `<!--#name-->` = a shared partial from apps/web/partials/. An unknown key or partial fails the build instead of shipping a raw marker.
export type Messages = Readonly<Record<string, string>>;

export const escape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Fill {
  readonly lang: string;
  readonly origin: string;
  /** Build values next to the locale (`build.*`, `page.*`), escaped like text. */
  readonly vars?: Readonly<Record<string, string>>;
  /** Trusted markup for `{{{key}}}`. */
  readonly raw?: Readonly<Record<string, string>>;
}

export function includePartials(html: string, partial: (name: string) => string): string {
  return html.replace(/^[ \t]*<!--#([a-z]+)-->\n?/gm, (_m, name: string) => partial(name));
}

export function fillHtml(html: string, messages: Messages, fill: Fill): string {
  const withRaw = html.replace(/\{\{\{([a-z0-9_.]+)\}\}\}/g, (_m, key: string) => {
    const v = fill.raw?.[key];
    if (v === undefined) throw new Error(`page ${fill.lang}: missing raw ${key}`);
    return v;
  });
  return withRaw.replace(/\{\{([a-z0-9_.]+)\}\}/g, (_m, key: string) => {
    if (key === "lang") return fill.lang;
    if (key === "origin") return escape(fill.origin.replace(/\/+$/, ""));
    const v = fill.vars?.[key] ?? messages[key];
    if (v === undefined) throw new Error(`locale ${fill.lang}: missing ${key}`);
    return escape(v);
  });
}
