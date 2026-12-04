// The front page of junglebox.aaronmorais.com. It borrows the game's own art,
// runs the game's show reel in the big screen, and turns the App Store button
// on by itself the day the app is live.

import { boxOpenSvg } from "./art/props";
import { logoSvg, portrait } from "./art/ui";
import { stats, watchPage } from "./game/stats";

const APP_ID = "6842727192";
const STORE_URL = `https://apps.apple.com/app/id${APP_ID}`;

const $ = (id: string) => document.getElementById(id);

// ---- Who came by, and from where. See game/stats.ts. ----------------------------

stats.start("site", document.documentElement.dataset.build ?? "", new URLSearchParams(location.search), location);
watchPage(stats);
stats.note("view", { page: location.pathname, robot: navigator.webdriver === true }, true);
document.addEventListener("click", (e) => {
  const link = (e.target as HTMLElement | null)?.closest?.("a");
  if (!link) return;
  const what = link.id === "store" ? "store" : link.classList.contains("screen-link") ? "screen" : link.classList.contains("btn") ? "play" : "";
  if (what) {
    stats.note("cta", { what });
    stats.flush();
  }
});

// ---- Art -----------------------------------------------------------------------

const logo = $("logo");
if (logo) logo.innerHTML = logoSvg();

const belt = $("belt");
if (belt) {
  const riders = ["penguin", "lion", "pig", "hippo", "elephant"] as const;
  riders.forEach((r, i) => {
    const el = document.createElement("div");
    el.className = "rider";
    el.innerHTML = portrait(r, { key: `land${i}` });
    el.style.animationDelay = `${-i * 5.2}s`;
    (el.firstElementChild as HTMLElement).style.animationDelay = `${-i * 0.23}s`;
    belt.append(el);
  });
}

const carry = $("art-carry");
if (carry) carry.innerHTML = `<span class="box">${boxOpenSvg("penguin", "lc")}</span><span class="held">${portrait("penguin", { expr: "flail", key: "lcp" })}</span>`;

const ship = $("art-ship");
if (ship) ship.innerHTML = `<span class="box">${boxOpenSvg("lion", "ls")}<b class="num zero">0</b><b class="tap">TAP!</b></span>`;

const pig = $("art-pig");
if (pig) pig.innerHTML = `<span class="strip"></span><span class="pig">${portrait("pig", { key: "lpig" })}</span>`;

// ---- The big screen: the game playing itself -----------------------------------------

const screen = $("screen");
const calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
if (screen && !calm) {
  const start = () => {
    const frame = document.createElement("iframe");
    frame.src = "play/?attract=1";
    frame.title = "Jungle Box, playing itself";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.addEventListener("load", () => window.setTimeout(() => screen.classList.add("live"), 700));
    screen.insertBefore(frame, screen.firstChild);
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start);
}

// ---- The App Store button -------------------------------------------------------------
// Apple's lookup answers whether the app is on the store yet. Until it is, the
// button says so. After that it is Apple's own badge, linked to the store page.

const store = $("store");
function goLive(): void {
  if (!store || store.classList.contains("live")) return;
  const link = document.createElement("a");
  link.id = "store";
  link.className = "store live";
  link.href = STORE_URL;
  link.setAttribute("aria-label", "Download Jungle Box on the App Store");
  const badge = new Image();
  badge.alt = "Download on the App Store";
  badge.height = 56;
  badge.onerror = () => {
    link.classList.add("plain");
    link.textContent = "Get it on the App Store";
  };
  badge.src = "https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/en-us?size=250x83";
  link.append(badge);
  store.replaceWith(link);
}

declare global {
  interface Window {
    __jbStore?: (r: { resultCount?: number }) => void;
  }
}
window.__jbStore = (r) => {
  if (r && (r.resultCount ?? 0) > 0) goLive();
};
if (store && location.protocol !== "file:") {
  const ask = document.createElement("script");
  ask.src = `https://itunes.apple.com/lookup?id=${APP_ID}&callback=__jbStore`;
  ask.async = true;
  document.head.append(ask);
}
if (new URLSearchParams(location.search).has("live")) goLive();

export {};
