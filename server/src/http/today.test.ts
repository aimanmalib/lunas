// READY line "today N · total": paid charges since the merchant's local midnight, and the offline demo pay on the fake chain.
import { describe, expect, it } from "vitest";
import { fakeDemoPay } from "../demo/setup.js";
import { config, harness, minNano } from "../testing/harness.js";
import { dayStart } from "./context.js";

const HOUR = 3_600_000;

describe("dayStart", () => {
  it("starts the day at local midnight for the configured offset", () => {
    const at = Date.UTC(2026, 10, 27, 15, 59); // 23:59 at UTC+8
    expect(dayStart(at, 480)).toBe(Date.UTC(2026, 10, 26, 16, 0));
    expect(dayStart(at + 60_000, 480)).toBe(Date.UTC(2026, 10, 27, 16, 0));
    expect(dayStart(at, 0)).toBe(Date.UTC(2026, 10, 27, 0, 0));
  });
});

describe("GET /api/state today", () => {
  it("counts paid charges of the current local day only, on the fake chain via demo pay", async () => {
    const h = await harness({ demoPay: fakeDemoPay });
    const d = await h.device();
    const pay = async (): Promise<void> => {
      expect((await d.charge(minNano)).statusCode).toBe(201);
      const res = await h.app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId: d.shop.id } });
      expect(res.statusCode).toBe(202);
      await h.watcher.tick();
    };
    await pay();
    await pay();
    let state = (await d.state()).json<{ today: { count: number; totalNano: string }; lastPaid: { simulated: boolean } }>();
    expect(state.today).toEqual({ count: 2, totalNano: (minNano * 2n).toString() });
    expect(state.lastPaid.simulated).toBe(true);

    h.advance(24 * HOUR);
    state = (await d.state()).json();
    expect(state.today).toEqual({ count: 0, totalNano: "0" });
    await h.app.close();
  });

  it("keeps the configured offset inside a real time zone range", () => {
    expect(Math.abs(config.lens.today_utc_offset_min)).toBeLessThanOrEqual(840);
  });
});
