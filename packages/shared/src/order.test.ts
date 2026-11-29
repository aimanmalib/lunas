import { describe, expect, it } from "vitest";
import { gramToNano } from "./nano.js";
import { orderPrompt, parseSpokenOrder, type OrderItem } from "./order.js";

const menu: OrderItem[] = [
  { label: "Kopi O", amountNano: gramToNano("0.02") },
  { label: "Teh tarik", amountNano: gramToNano("0.03") },
  { label: "Roti bakar", amountNano: gramToNano("0.05") },
];
const range = { min: gramToNano("0.01"), max: gramToNano("0.10") };

describe("parseSpokenOrder", () => {
  // Every text below is what faster-whisper base.en returned for a text-to-speech clip, primed with orderPrompt (ADR-0048).
  it.each([
    ["Two teh tarik.", "2 x Teh tarik", "0.06"],
    ["Two teh tarikki.", "2 x Teh tarik", "0.06"],
    ["One kopi o.", "Kopi O", "0.02"],
    ["Roti bakar.", "Roti bakar", "0.05"],
    ["Two roti bakar.", "2 x Roti bakar", "0.1"],
    ["Rotibaker.", "Roti bakar", "0.05"],
    ["Roti-Bakar.", "Roti bakar", "0.05"],
    ["Ah, Teh tarik, please.", "Teh tarik", "0.03"],
    ["A Teh tarik please", "Teh tarik", "0.03"],
  ])("reads %j as %s", (heard, label, gram) => {
    const r = parseSpokenOrder(heard, menu, range);
    expect(r).toMatchObject({ ok: true, label, nano: gramToNano(gram) });
  });

  it("counts only the first item named, as the prompt's menu sometimes follows the words heard", () => {
    expect(parseSpokenOrder("Three kopi o, one teh tarik.", menu, range)).toMatchObject({ ok: true, qty: 3, item: "Kopi O" });
    expect(parseSpokenOrder("On Kopi O, Teh tarik.", menu, range)).toMatchObject({ ok: true, qty: 1, item: "Kopi O" });
  });

  it("refuses the prompt read back instead of speech: the word menu, or three different items", () => {
    expect(parseSpokenOrder("Menu: Kopi O, Teh tarik, Roti bakar.", menu, range)).toEqual({ ok: false, reason: "unclear" });
    expect(parseSpokenOrder("Kopi O, Teh tarik, Roti bakar.", menu, range)).toEqual({ ok: false, reason: "unclear" });
    expect(parseSpokenOrder("Two teh tarik, one kopi o.", menu, range)).toMatchObject({ ok: true, qty: 2, item: "Teh tarik" });
  });

  it("refuses an order when a number word is not followed by an item name", () => {
    expect(parseSpokenOrder("Two data, Roti Bakar.", menu, range)).toEqual({ ok: false, reason: "unclear" });
    expect(parseSpokenOrder("One in copio.", menu, range)).toEqual({ ok: false, reason: "unclear" });
  });

  it("leaves amounts and unknown words to the amount grammar", () => {
    expect(parseSpokenOrder("five cents", menu, range)).toEqual({ ok: false, reason: "no_item" });
    expect(parseSpokenOrder("One eko p o.", menu, range)).toEqual({ ok: false, reason: "no_item" });
    expect(parseSpokenOrder("", menu, range)).toEqual({ ok: false, reason: "no_item" });
    expect(parseSpokenOrder("two teh tarik", [], range)).toEqual({ ok: false, reason: "no_item" });
  });

  it("keeps the demo range", () => {
    expect(parseSpokenOrder("three roti bakar", menu, range)).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSpokenOrder("three roti bakar", menu)).toMatchObject({ ok: true, nano: gramToNano("0.15") });
  });

  it("matches short names exactly and reads number words inside a name as part of it", () => {
    const short: OrderItem[] = [{ label: "Tea", amountNano: gramToNano("0.02") }, { label: "Seven Up", amountNano: gramToNano("0.04") }];
    expect(parseSpokenOrder("the", short).ok).toBe(false);
    expect(parseSpokenOrder("two tea", short)).toMatchObject({ ok: true, qty: 2, item: "Tea" });
    expect(parseSpokenOrder("two seven up", short)).toMatchObject({ ok: true, qty: 2, item: "Seven Up" });
    expect(parseSpokenOrder("seven up", short)).toMatchObject({ ok: true, qty: 1, item: "Seven Up" });
  });
});

describe("orderPrompt", () => {
  it("names the menu and two example orders before the amount examples", () => {
    expect(orderPrompt(menu, "Amounts: five cents.")).toBe(
      "Menu: Kopi O, Teh tarik, Roti bakar. Orders like two kopi o, one teh tarik. Amounts: five cents.",
    );
    expect(orderPrompt([], "Amounts: five cents.")).toBe("Amounts: five cents.");
  });
});
