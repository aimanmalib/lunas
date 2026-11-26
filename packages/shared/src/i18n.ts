// Tiny i18n: every user-facing string lives in locales/<lang>.json, never in code.
// Placeholders use {name}. A missing key returns the key itself so a gap is visible, not blank.

export type Locale = "en" | "ms";
export type Messages = Readonly<Record<string, string>>;
export type Vars = Readonly<Record<string, string | number | bigint>>;

const PLACEHOLDER = /\{([a-z_]+)\}/g;

export function t(messages: Messages, key: string, vars: Vars = {}): string {
  const template = messages[key];
  if (template === undefined) return key;
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    const value = vars[name];
    return value === undefined ? whole : String(value);
  });
}

export function placeholders(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((m) => m[1] ?? "").sort();
}

/** Differences between two locale files: keys missing on either side and keys whose placeholders differ. */
export function compareLocales(base: Messages, other: Messages): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(base)) {
    const theirs = other[key];
    if (theirs === undefined) {
      problems.push(`missing: ${key}`);
      continue;
    }
    const a = placeholders(base[key] ?? "").join(",");
    const b = placeholders(theirs).join(",");
    if (a !== b) problems.push(`placeholders differ: ${key} (${a} vs ${b})`);
  }
  for (const key of Object.keys(other)) {
    if (!(key in base)) problems.push(`extra: ${key}`);
  }
  return problems;
}
