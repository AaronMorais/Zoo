// The front page of junglebox.aaronmorais.com. It borrows the game's own art,
// runs the game's show reel in the big screen, and dresses the App Store link
// in Apple's badge.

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
// The app is on the App Store, so the page ships with a plain link to it. Once
// Apple's own badge has loaded, the badge takes the plain link's place.

const store = $("store") as HTMLAnchorElement | null;
if (store) {
  store.href = STORE_URL;
  const badge = new Image();
  badge.alt = "Download on the App Store";
  badge.height = 56;
  badge.onload = () => {
    store.classList.remove("plain");
    store.replaceChildren(badge);
  };
  badge.src = "https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/en-us?size=250x83";
}

export {};
