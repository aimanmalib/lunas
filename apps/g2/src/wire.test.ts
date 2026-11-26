import { describe, expect, it } from "vitest";
import { chargeEvents, presetOrder, stateEvents, type ChargeJson, type StateJson } from "./wire.js";

const charge = (status: ChargeJson["status"], id = "c1", receivedNano = "0"): ChargeJson => ({
  id, code: "AB12", amountNano: "50000000", receivedNano, status, network: "testnet", createdAt: 1, expiresAt: 2,
});
const state = (o: Partial<StateJson> = {}): StateJson => ({
  shop: { id: "s", name: "S", mode: "demo", network: "testnet", address: "a" },
  presets: [],
  charge: null,
  lastPaid: null,
  today: { count: 0, totalNano: "0" },
  chain: { name: "fake", simulated: true, online: true },
  settings: { ttlS: 180, paidHoldS: 8 },
  serverTime: 0,
  ...o,
});
const types = (es: { type: string }[]): string[] => es.map((e) => e.type);

describe("wire", () => {
  it("never derives PAID from a charge row", () => {
    expect(chargeEvents(charge("paid"))).toEqual([]);
    expect(types(chargeEvents(charge("open")))).toEqual(["charge_open"]);
    expect(types(chargeEvents(charge("open", "c1", "1")))).toEqual(["charge_open", "short"]);
    expect(types(chargeEvents(charge("expired")))).toEqual(["expired"]);
    expect(types(chargeEvents(charge("cancelled")))).toEqual(["cancelled"]);
  });

  it("puts the most recently used preset first and keeps the configured order otherwise", () => {
    const p = (amountNano: string, lastUsedAt: number | null) => ({ labelKey: null, label: null, amountNano, lastUsedAt });
    expect(presetOrder([p("1", null), p("2", null), p("3", null)])).toEqual([1n, 2n, 3n]);
    expect(presetOrder([p("1", 5), p("2", null), p("3", 9)])).toEqual([3n, 1n, 2n]);
  });

  it("goes OFFLINE when the chain is offline, whatever the charge says", () => {
    expect(types(stateEvents(state({ chain: { name: "x", simulated: false, online: false }, charge: charge("open") }), null))).toEqual(["presets", "offline"]);
  });

  it("restores PAID after a reconnect only for the charge the lens was waiting on, from the server's paid record", () => {
    const lastPaid = { hash: "h", from: "f", amountNano: "50000000", chargeId: "c1", at: 1, simulated: true };
    expect(types(stateEvents(state({ charge: charge("paid"), lastPaid }), "c1"))).toEqual(["presets", "connected", "paid"]);
    expect(types(stateEvents(state({ charge: charge("paid"), lastPaid }), null))).toEqual(["presets", "connected"]);
    expect(types(stateEvents(state({ charge: charge("paid"), lastPaid: { ...lastPaid, chargeId: "c0" } }), "c1"))).toEqual(["presets", "connected"]);
    expect(types(stateEvents(state({ charge: charge("expired") }), "c1"))).toEqual(["presets", "connected", "expired"]);
    expect(types(stateEvents(state({ charge: null }), "c1"))).toEqual(["presets", "connected", "cancelled"]);
  });
});
