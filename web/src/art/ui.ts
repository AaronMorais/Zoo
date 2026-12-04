// Menu art: the logo banner and the small white glyphs on the buttons.

import { Rider } from "../core/defs";
import { HAT_Y, INK, animalBody } from "./animals";
import { HAT_ART } from "./props";

const g = (body: string, vb = "0 0 32 32") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;
const W = `fill="#fff"`;
const S = `fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"`;

export const ICON = {
  play: g(`<path d="M9,5.5 L27,16 L9,26.5 L13,16 Z" ${W} stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`),
  pause: g(`<rect x="7" y="5" width="6.5" height="22" rx="2" fill="${INK}"/><rect x="18.5" y="5" width="6.5" height="22" rx="2" fill="${INK}"/>`),
  back: g(`<path d="M19,6 L9,16 L19,26" ${S}/>`),
  next: g(`<path d="M13,6 L23,16 L13,26" ${S}/>`),
  prevDark: g(`<path d="M19,6 L9,16 L19,26" fill="none" stroke="#6b2d5c" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  nextDark: g(`<path d="M13,6 L23,16 L13,26" fill="none" stroke="#6b2d5c" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  restart: g(`<path d="M25.5,16 a9.5,9.5 0 1 1 -3.6,-7.4" ${S}/><path d="M23.5,3.5 v6.5 h-6.5" ${S}/>`),
  home: g(`<path d="M5,15.5 L16,5.5 L27,15.5" ${S}/><path d="M8.5,14 V26 H23.5 V14" ${S}/>`),
  homeDark: g(
    `<path d="M5,15.5 L16,5.5 L27,15.5" fill="none" stroke="#6b2d5c" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.5,14 V26 H23.5 V14" fill="none" stroke="#6b2d5c" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  gear: g(
    `<path d="M16,3.5 l2.2,3.3 3.9,-.8 .8,3.9 3.3,2.2 -2,3.4 2,3.4 -3.3,2.2 -.8,3.9 -3.9,-.8 -2.2,3.3 -2.2,-3.3 -3.9,.8 -.8,-3.9 -3.3,-2.2 2,-3.4 -2,-3.4 3.3,-2.2 .8,-3.9 3.9,.8 z" ${W}/><circle cx="16" cy="15.5" r="4.6" fill="#c2409f"/>`,
  ),
  gearDark: g(
    `<path d="M16,3.5 l2.2,3.3 3.9,-.8 .8,3.9 3.3,2.2 -2,3.4 2,3.4 -3.3,2.2 -.8,3.9 -3.9,-.8 -2.2,3.3 -2.2,-3.3 -3.9,.8 -.8,-3.9 -3.3,-2.2 2,-3.4 -2,-3.4 3.3,-2.2 .8,-3.9 3.9,.8 z" fill="#6b2d5c"/><circle cx="16" cy="15.5" r="4.6" fill="#fff"/>`,
  ),
  missions: g(
    `<rect x="6" y="6" width="20" height="22" rx="3.5" ${S}/><rect x="11.5" y="3" width="9" height="6" rx="2" ${W}/><path d="M11,16 l3,3 l6.5,-6.5" ${S}/><path d="M11,24 h10" ${S}/>`,
  ),
  hat: g(`<path d="M8,22 V11 a3,3 0 0 1 3,-3 h10 a3,3 0 0 1 3,3 V22" ${W}/><rect x="3" y="21" width="26" height="5.5" rx="2.75" ${W}/><rect x="8" y="16.5" width="16" height="3" fill="#7d2468"/>`),
  help: g(`<path d="M10.5,11.5 a5.5,5.5 0 1 1 8.6,4.6 c-2,1.3 -3.1,2.2 -3.1,4.6" ${S}/><circle cx="16" cy="26" r="2.3" ${W}/>`),
  music: g(`<path d="M12,23 V7.5 L25,5 V20.5" ${S}/><circle cx="9" cy="23" r="3.6" ${W}/><circle cx="22" cy="20.5" r="3.6" ${W}/>`),
  sound: g(`<path d="M5,12.5 h5 l7,-6 v19 l-7,-6 h-5 z" ${W} stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M21.5,11 q4,5 0,10 M25,7.5 q7,8.5 0,17" ${S}/>`),
  buzz: g(`<rect x="10.5" y="4.5" width="11" height="23" rx="3" ${S}/><path d="M4.5,11 v10 M27.5,11 v10" ${S}/>`),
  lock: g(`<rect x="7" y="14" width="18" height="13.5" rx="3.5" fill="#5d5670"/><path d="M11,14 V10.5 a5,5 0 0 1 10,0 V14" fill="none" stroke="#5d5670" stroke-width="3.4" stroke-linecap="round"/>`),
  check: g(`<path d="M6,17 l6.5,6.5 L26,9.5" fill="none" stroke="#2b8a3e" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>`),
  snow: g(`<path d="M16,3 V29 M4.7,9.5 L27.3,22.5 M27.3,9.5 L4.7,22.5" ${S}/>`),
  roar: g(`<path d="M5,24 L10,8 L15,19 L19,5 L27,24" ${S}/>`),
  arrow: g(`<path d="M4,16 H24 M17,8 L25,16 L17,24" fill="none" stroke="#ced4da" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`),
  finger: g(
    `<path d="M13,27 l-5,-7.5 q-1.6,-2.6 .8,-3.4 q1.6,-.4 3,1.4 l1.2,1.6 V6.5 a2.3,2.3 0 0 1 4.6,0 V14 l5.4,1.2 q2.6,.7 2.4,3.4 l-.8,8.4 z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`,
  ),
};

/** An animal as a standalone picture for menus, optionally wearing a hat. */
export function portrait(rider: Rider, opts: { hat?: string; gold?: boolean; expr?: "full" | "flail" | "blink" | "print"; key?: string } = {}): string {
  const key = opts.key ?? "p";
  const hat =
    opts.hat && opts.hat !== "none" && HAT_ART[opts.hat]
      ? `<g transform="translate(${60 - 28.5},${HAT_Y[rider] - 44 * 0.95 + 4}) scale(.95)">${HAT_ART[opts.hat]}</g>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${animalBody(rider, opts.expr ?? "full", opts.gold ?? false, key)}${hat}</svg>`;
}

/**
 * The title banner: a white ribbon across the sky with the name in a circus
 * face, after the 2012 main menu.
 */
export function logoSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 230" role="img" aria-label="Jungle Box">
  <defs>
    <linearGradient id="lgb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3f3fc"/></linearGradient>
    <path id="lgarc" d="M70,150 Q330,92 590,150"/>
  </defs>
  <g stroke="${INK}" stroke-width="4" stroke-linejoin="round">
    <path d="M86,150 L20,142 L40,176 L8,206 L92,204 L118,176 Z" fill="#cfe9f9"/>
    <path d="M574,150 L640,142 L620,176 L652,206 L568,204 L542,176 Z" fill="#cfe9f9"/>
    <path d="M86,150 L118,176 L118,150 Z" fill="#9cc8e4"/>
    <path d="M574,150 L542,176 L542,150 Z" fill="#9cc8e4"/>
    <path d="M52,62 Q330,2 608,62 L608,180 Q330,122 52,180 Z" fill="url(#lgb)"/>
  </g>
  <text font-family="Rye, Georgia, serif" font-size="86" text-anchor="middle" letter-spacing="1">
    <textPath href="#lgarc" startOffset="50%" fill="#c9a0c0" transform="translate(3,4)"><tspan dx="3" dy="4">Jungle Box</tspan></textPath>
  </text>
  <text font-family="Rye, Georgia, serif" font-size="86" text-anchor="middle" letter-spacing="1" fill="#6b2d5c">
    <textPath href="#lgarc" startOffset="50%">Jungle Box</textPath>
  </text>
  <text x="330" y="198" font-family="Fredoka, Arial Rounded MT Bold, Helvetica, sans-serif" font-size="21" font-weight="500" text-anchor="middle" fill="#fff" letter-spacing=".3">a TapA Studios game</text>
</svg>`;
}

/** The app icon: the precious penguin popping out of a box, on the menu's sky. 1024 x 1024, full bleed. */
export function iconSvg(): string {
  const OUT = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="icbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b8fe0"/><stop offset="1" stop-color="#9adcfb"/></linearGradient>
    <linearGradient id="icf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#edc48d"/><stop offset="1" stop-color="#c88d50"/></linearGradient>
    <linearGradient id="ici" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a2f17"/><stop offset="1" stop-color="#75492a"/></linearGradient>
    <pattern id="icgrid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40,0 H0 V40" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="2"/></pattern>
  </defs>
  <rect width="1024" height="1024" fill="url(#icbg)"/>
  <rect width="1024" height="1024" fill="url(#icgrid)"/>
  <g fill="#fff" opacity=".9"><ellipse cx="150" cy="330" rx="170" ry="58"/><circle cx="110" cy="290" r="70"/><circle cx="210" cy="300" r="52"/><ellipse cx="900" cy="210" rx="150" ry="50"/><circle cx="880" cy="170" r="62"/><circle cx="960" cy="185" r="44"/></g>
  <ellipse cx="512" cy="934" rx="330" ry="34" fill="#0b3c66" opacity=".22"/>
  <g transform="translate(512,640) scale(6.5) translate(-60,-62)">
    <path d="M27,33 L33,15 H87 L93,33 Z" fill="#b97f45" ${OUT}/>
    <path d="M20,33 H100 V46 H20 Z" fill="url(#ici)" ${OUT}/>
  </g>
  <g transform="translate(512,372) scale(6.6) translate(-60,-62)">${animalBody("penguin", "full", false, "ic")}</g>
  <g transform="translate(512,640) scale(6.5) translate(-60,-62)">
    <path d="M20,33 L5,22 L12,13 L27,24 Z" fill="#dcab6f" ${OUT}/>
    <path d="M100,33 L115,22 L108,13 L93,24 Z" fill="#dcab6f" ${OUT}/>
    <rect x="18" y="40" width="84" height="68" rx="6" fill="url(#icf)" ${OUT}/>
    <path d="M18,42 H102 L97,54 H23 Z" fill="#f4d5a6" ${OUT}/>
    <g fill="#a8713a" opacity=".85" transform="translate(60,81)"><ellipse cx="0" cy="6" rx="11" ry="9.5"/><circle cx="-13" cy="-7" r="4.6"/><circle cx="-4.6" cy="-13" r="4.6"/><circle cx="4.6" cy="-13" r="4.6"/><circle cx="13" cy="-7" r="4.6"/></g>
  </g>
</svg>`;
}
