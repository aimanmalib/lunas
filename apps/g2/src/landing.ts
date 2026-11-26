/// <reference lib="dom" />
// Mini landing for an ordinary browser (PRD §4.5): the Even app bridge never arrives, so after settings.bridgeWaitMs the page
// explains what this is, gives the one-line simulator command and a QR to load it on glasses. Never a blank page.
import { t, type Messages } from "@lunas/shared";
import { copyText, h } from "./dom.js";
import { qrSvg } from "./qr.js";
import type { Settings } from "./settings.js";

export function simulatorCommand(settings: Settings, pageUrl: string): string {
  return `npx ${settings.simulatorPackage} ${pageUrl}`;
}

export function mountLanding(root: HTMLElement, m: Messages, settings: Settings, pageUrl: string): void {
  const command = simulatorCommand(settings, pageUrl);
  const copy = h("button", { type: "button", class: "btn btn--quiet" }, t(m, "landing.copy"));
  copy.addEventListener("click", () => {
    void copyText(command).then((ok) => {
      if (ok) copy.textContent = t(m, "landing.copied");
    });
  });
  const qr = h("div", { class: "qr", role: "img", "aria-label": t(m, "landing.qr") });
  qr.innerHTML = qrSvg(pageUrl);
  root.replaceChildren(
    h("header", { class: "phone__head" }, h("h1", { class: "phone__name" }, t(m, "app.name"))),
    h("p", { class: "landing__tagline" }, t(m, "app.tagline")),
    h("p", { class: "phone__text" }, t(m, "landing.lead")),
    h(
      "section",
      { class: "card" },
      h("p", { class: "phone__text" }, t(m, "landing.try")),
      h("pre", { class: "cmd" }, h("code", {}, command)),
      copy,
    ),
    h("section", { class: "card card--pay" }, h("div", { class: "pay" }, qr, h("p", { class: "phone__note" }, t(m, "landing.qr")))),
    h("p", {}, h("a", { class: "phone__link", href: `${settings.publicOrigin}/` }, t(m, "landing.more"))),
    h("p", { class: "phone__fine" }, t(m, "app.unofficial")),
  );
}
