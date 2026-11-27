/// <reference lib="dom" />
// Phone side inside the Even app (PRD §4.5): what the lens shows right now, the demo controls, the customer pay page QR and
// the language. Official Even tokens (docs/DESIGN.md); every word from locales/.
import { t } from "@lunas/shared";
import type { Controller, Snapshot } from "./controller.js";
import { h } from "./dom.js";
import { qrSvg } from "./qr.js";
import type { Settings } from "./settings.js";

const MIRROR_SLOTS = ["main", "second", "third", "hint"] as const;

export function mountPhone(root: HTMLElement, app: Controller, settings: Settings): void {
  const name = h("h1", { class: "phone__name" });
  const shop = h("p", { class: "phone__shop" });
  const langButtons = (["en", "ms"] as const).map((lang) => {
    const b = h("button", { type: "button", class: "seg__btn", "data-lang": lang }, lang === "en" ? "EN" : "BM");
    b.addEventListener("click", () => void app.setLanguage(lang));
    return b;
  });
  const lang = h("div", { class: "seg", role: "group" }, ...langButtons);

  const mirrorTitle = h("h2", { class: "phone__h2", id: "lens-title" });
  const mirror = h("div", { class: "mirror", role: "status", "aria-live": "polite", "aria-labelledby": "lens-title" });
  const mirrorLines = MIRROR_SLOTS.map((slot) => {
    const line = h("p", { class: `mirror__line mirror__line--${slot}` });
    mirror.append(line);
    return line;
  });
  const simNote = h("p", { class: "phone__note phone__note--sim", hidden: true });

  const simulate = h("button", { type: "button", class: "btn" }) as HTMLButtonElement;
  simulate.addEventListener("click", () => void app.simulateCustomer());
  const simHelp = h("p", { class: "phone__note" });
  const autoInput = h("input", { type: "checkbox", role: "switch", class: "switch__input", id: "autopay" }) as HTMLInputElement;
  autoInput.addEventListener("change", () => void app.setAutoPay(autoInput.checked));
  const autoText = h("span", { class: "switch__text" });
  const autoLabel = h("label", { class: "switch", for: "autopay" }, autoInput, autoText);
  const autoNote = h("p", { class: "phone__note" });
  const demo = h("section", { class: "card", hidden: true }, simulate, simHelp, autoLabel, autoNote);

  const problem = h("p", { class: "phone__problem", role: "alert", hidden: true });
  const late = h("p", { class: "phone__late", role: "status", hidden: true });

  const payTitle = h("h2", { class: "phone__h2", id: "pay-title" });
  const qr = h("div", { class: "qr", role: "img" });
  const payLink = h("a", { class: "phone__link", rel: "noopener" });
  const payNote = h("p", { class: "phone__note" });
  const pay = h("section", { class: "card card--pay", "aria-labelledby": "pay-title", hidden: true }, payTitle, h("div", { class: "pay" }, qr, h("div", {}, payNote, payLink)));

  const unofficial = h("p", { class: "phone__fine" });

  root.replaceChildren(
    h("header", { class: "phone__head" }, h("div", {}, name, shop), lang),
    h("section", { class: "phone__lens" }, mirrorTitle, mirror, simNote),
    late,
    problem,
    demo,
    pay,
    unofficial,
  );

  let qrFor = "";
  const render = (s: Snapshot): void => {
    const m = app.messages();
    document.documentElement.lang = s.language;
    name.textContent = t(m, "app.name");
    shop.textContent = s.shop ? `${s.shop.name} · ${t(m, `network.${s.shop.network}`)}` : t(m, "screen.boot.sub");
    lang.setAttribute("aria-label", t(m, "phone.language"));
    for (const b of langButtons) b.setAttribute("aria-pressed", String(b.dataset["lang"] === s.language));

    mirrorTitle.textContent = t(m, "phone.lens");
    const lines = s.view.layout === "text" ? s.view.lines : { main: s.view.items.join("\n"), second: "", third: "", hint: s.view.hint };
    MIRROR_SLOTS.forEach((slot, i) => {
      const el = mirrorLines[i];
      if (!el) return;
      el.textContent = lines[slot];
      el.hidden = lines[slot] === "";
    });
    mirror.dataset["screen"] = s.screen;
    simNote.hidden = !s.simulated;
    simNote.textContent = t(m, "phone.simulated");

    late.hidden = s.lagS === null;
    late.textContent = s.lagS === null ? "" : t(m, "phone.late", { lag: s.lagS });
    problem.hidden = s.problem === null;
    problem.textContent = s.problem ? t(m, s.problem) : "";

    const isDemo = s.shop?.mode === "demo";
    demo.hidden = !isDemo;
    simulate.textContent = t(m, "phone.simulate");
    simulate.disabled = !s.canSimulate;
    simHelp.textContent = s.canSimulate ? "" : s.chargeId ? t(m, "phone.simulate.sent") : t(m, "phone.simulate.idle");
    simHelp.hidden = simHelp.textContent === "";
    autoInput.checked = s.autoPay;
    autoText.textContent = t(m, "phone.autopay", { seconds: settings.autoPayDelayS });
    autoNote.textContent = t(m, "phone.autopay.note");

    pay.hidden = s.shop === null;
    if (s.shop) {
      const url = `${settings.publicOrigin}/p/${encodeURIComponent(s.shop.id)}`;
      if (url !== qrFor) {
        qr.innerHTML = qrSvg(url);
        qrFor = url;
      }
      qr.setAttribute("aria-label", t(m, "phone.paypage"));
      payTitle.textContent = t(m, "phone.paypage");
      payNote.textContent = t(m, "phone.paypage.note");
      payLink.textContent = url.replace(/^https?:\/\//, "");
      payLink.setAttribute("href", url);
    }
    unofficial.textContent = t(m, "app.unofficial");
  };
  app.subscribe(render);
}
