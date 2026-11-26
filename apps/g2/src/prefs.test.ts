import { describe, expect, it } from "vitest";
import { EMPTY_PREFS, PrefsStore, decodePrefs, type KeyValue } from "./prefs.js";
import { MemoryKv } from "./testing/fakes.js";

const broken: KeyValue = { get: () => Promise.reject(new Error("no bridge")), set: () => Promise.reject(new Error("no bridge")) };

describe("prefs", () => {
  it("survives garbage and keeps only known values", () => {
    expect(decodePrefs("{not json")).toEqual(EMPTY_PREFS);
    expect(decodePrefs(JSON.stringify({ language: "fr", autoPay: "yes", deviceToken: "" }))).toEqual(EMPTY_PREFS);
  });

  it("writes every store and reads from the first one that has a device", async () => {
    const a = new MemoryKv();
    const b = new MemoryKv();
    const p = { ...EMPTY_PREFS, deviceToken: "d", language: "ms" as const, autoPay: false };
    await new PrefsStore([broken, a, b]).save(p);
    expect(await new PrefsStore([broken, new MemoryKv(), b]).load()).toEqual(p);
    expect(await new PrefsStore([new MemoryKv()]).load()).toEqual(EMPTY_PREFS);
  });

  it("keeps the storage slot paired devices already use", async () => {
    const kv = new MemoryKv();
    await new PrefsStore([kv]).save({ ...EMPTY_PREFS, deviceToken: "d" });
    expect([...kv.data.keys()]).toEqual([["lunas", "prefs", "v1"].join(".")]);
  });
});
