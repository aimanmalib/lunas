import { mkdtempSync, rmSync, statSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatSecrets, parseSecrets, readSecrets, writeSecrets } from "./secrets.js";

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "lunas-secrets-"));
  dirs.push(d);
  return d;
};
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("secrets.env", () => {
  it("parses KEY=VALUE with comments and quotes", () => {
    expect(parseSecrets('# c\n\nA_B="x y z"\nC=1\n')).toEqual({ A_B: "x y z", C: "1" });
    expect(() => parseSecrets("lower=1")).toThrow();
    expect(() => parseSecrets("NOEQUALS")).toThrow();
  });

  it("round-trips and refuses values that could break the file", () => {
    const s = { B: "two words", A: "1" };
    expect(parseSecrets(formatSecrets(s))).toEqual(s);
    expect(() => formatSecrets({ A: 'x"y' })).toThrow();
    expect(() => formatSecrets({ A: "x\ny" })).toThrow();
  });

  it("writes mode 0600 and refuses to read a file others can read", () => {
    const p = join(tmp(), "state", "secrets.env");
    writeSecrets(p, { K: "v" });
    expect(statSync(p).mode & 0o777).toBe(0o600);
    expect(readSecrets(p)).toEqual({ K: "v" });
    chmodSync(p, 0o644);
    expect(() => readSecrets(p)).toThrow(/0600/);
  });

  it("treats a missing file as empty", () => {
    expect(readSecrets(join(tmp(), "none.env"))).toEqual({});
    const p = join(tmp(), "x.env");
    writeFileSync(p, "A=1\n", { mode: 0o600 });
    expect(readSecrets(p)).toEqual({ A: "1" });
  });
});
