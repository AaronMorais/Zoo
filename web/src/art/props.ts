// Boxes, hats and the other props, as SVG.

import { Species } from "../core/defs";
import { INK, animalBody } from "./animals";

const OUT = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
const THIN = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;

function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
}

/** An open cardboard box with its animal printed on the front, like the 2012 boxes. 120 x 120 tile. */
export function boxOpenSvg(species: Species, key = ""): string {
  const k = `${key}box${species}`;
  return svg(
    120,
    120,
    `<defs>
      <linearGradient id="${k}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9bd84"/><stop offset="1" stop-color="#c88d50"/></linearGradient>
      <linearGradient id="${k}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a2f17"/><stop offset="1" stop-color="#75492a"/></linearGradient>
    </defs>` +
      // Back flap, then the dark inside of the box.
      `<path d="M27,33 L33,15 H87 L93,33 Z" fill="#b97f45" ${OUT}/>` +
      `<path d="M20,33 H100 V46 H20 Z" fill="url(#${k}i)" ${OUT}/>` +
      // Side flaps, folded out.
      `<path d="M20,33 L5,22 L12,13 L27,24 Z" fill="#dcab6f" ${OUT}/>` +
      `<path d="M100,33 L115,22 L108,13 L93,24 Z" fill="#dcab6f" ${OUT}/>` +
      // The front.
      `<rect x="18" y="40" width="84" height="68" rx="6" fill="url(#${k}f)" ${OUT}/>` +
      // Front flap, folded down.
      `<path d="M18,42 H102 L97,54 H23 Z" fill="#f1cf9d" ${OUT}/>` +
      `<path d="M26,102 h68" stroke="#a8713a" stroke-width="2" stroke-linecap="round" opacity=".6"/>` +
      `<g transform="translate(60,82) scale(.7) translate(-60,-62)">${animalBody(species, "print", false, k)}</g>`,
  );
}

/** The same box taped shut, shown while it ships. */
export function boxClosedSvg(species: Species, key = ""): string {
  const k = `${key}boxc${species}`;
  return svg(
    120,
    120,
    `<defs><linearGradient id="${k}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9bd84"/><stop offset="1" stop-color="#c88d50"/></linearGradient></defs>` +
      `<path d="M18,40 L28,24 H92 L102,40 Z" fill="#f1cf9d" ${OUT}/>` +
      `<rect x="18" y="40" width="84" height="68" rx="6" fill="url(#${k}f)" ${OUT}/>` +
      // Packing tape over the top and down the front.
      `<path d="M52,24 H68 V58 H52 Z" fill="#fff3d6" opacity=".9" ${THIN}/>` +
      `<path d="M26,102 h68" stroke="#a8713a" stroke-width="2" stroke-linecap="round" opacity=".6"/>` +
      `<g transform="translate(60,84) scale(.5) translate(-60,-62)">${animalBody(species, "print", false, k)}</g>`,
  );
}

/** Hats. Each is a 60 x 48 tile; the point (30, 44) sits on top of the head. */
export const HAT_ART: Record<string, string> = {
  party:
    `<path d="M13,43 L30,6 L47,43 Z" fill="#c2409f" ${OUT}/>` +
    `<path d="M21.5,24 L38.5,24 M17.5,34 L42.5,34" stroke="#ffd43b" stroke-width="4" stroke-linecap="butt"/>` +
    `<path d="M13,43 L30,6 L47,43 Z" fill="none" ${OUT}/>` +
    `<circle cx="30" cy="7" r="5.5" fill="#fff" ${THIN}/>`,
  hardhat:
    `<path d="M9,38 q0,-27 21,-27 q21,0 21,27 z" fill="#ffd43b" ${OUT}/>` +
    `<path d="M26,12 h8 v24 h-8 z" fill="#ffe680" ${THIN}/>` +
    `<rect x="4" y="36" width="52" height="8" rx="4" fill="#fab005" ${OUT}/>`,
  cap:
    `<path d="M12,42 q-1,-28 20,-28 q19,0 19,28 z" fill="#c2409f" ${OUT}/>` +
    `<path d="M40,36 q16,-2 19,7 q-12,3 -22,-1 z" fill="#8e2c75" ${OUT}/>` +
    `<circle cx="31" cy="14" r="2.6" fill="#fff"/>` +
    `<path d="M24,25 h12 M30,25 v11" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>`,
  bow:
    `<path d="M30,34 L8,20 q-5,14 0,28 Z" fill="#ff5fa2" ${OUT}/>` +
    `<path d="M30,34 L52,20 q5,14 0,28 Z" fill="#ff5fa2" ${OUT}/>` +
    `<rect x="24" y="27" width="12" height="14" rx="5" fill="#ff8fc0" ${OUT}/>`,
  tophat:
    `<rect x="15" y="6" width="30" height="32" rx="3" fill="#2b2b3a" ${OUT}/>` +
    `<rect x="15" y="27" width="30" height="7" fill="#c2409f"/>` +
    `<rect x="15" y="6" width="30" height="32" rx="3" fill="none" ${OUT}/>` +
    `<rect x="5" y="36" width="50" height="8" rx="4" fill="#2b2b3a" ${OUT}/>`,
  chef:
    `<circle cx="18" cy="19" r="11" fill="#fff" ${OUT}/><circle cx="42" cy="19" r="11" fill="#fff" ${OUT}/>` +
    `<circle cx="30" cy="14" r="12" fill="#fff" ${OUT}/>` +
    `<path d="M15,22 h30 v20 h-30 z" fill="#fff"/>` +
    `<rect x="14" y="30" width="32" height="13" rx="3" fill="#f1f3f5" ${OUT}/>`,
  cowboy:
    `<path d="M2,36 q8,10 28,8 q20,2 28,-8 q-6,-3 -12,2 h-32 q-6,-5 -12,-2 z" fill="#a8663a" ${OUT}/>` +
    `<path d="M15,38 q-2,-26 8,-27 q7,5 14,0 q10,1 8,27 z" fill="#c4834f" ${OUT}/>` +
    `<path d="M15.5,32 h29" stroke="#5a3620" stroke-width="4"/>`,
  propeller:
    `<path d="M12,43 q0,-24 18,-24 q18,0 18,24 z" fill="#4dabf7" ${OUT}/>` +
    `<path d="M24,20.5 q-4,10 -3,22.5 h18 q1,-12.5 -3,-22.5 z" fill="#ffd43b"/>` +
    `<path d="M12,43 q0,-24 18,-24 q18,0 18,24 z" fill="none" ${OUT}/>` +
    `<path d="M30,19 v-8" ${OUT}/>` +
    `<ellipse cx="19" cy="9" rx="11" ry="4" fill="#ff6b6b" ${THIN}/><ellipse cx="41" cy="9" rx="11" ry="4" fill="#ff6b6b" ${THIN}/>` +
    `<circle cx="30" cy="9" r="3" fill="${INK}"/>`,
  viking:
    `<path d="M14,28 q-14,-4 -10,-22 q7,10 15,10 z" fill="#f8f0dc" ${OUT}/>` +
    `<path d="M46,28 q14,-4 10,-22 q-7,10 -15,10 z" fill="#f8f0dc" ${OUT}/>` +
    `<path d="M11,43 q0,-27 19,-27 q19,0 19,27 z" fill="#adb5bd" ${OUT}/>` +
    `<rect x="9" y="36" width="42" height="8" rx="3" fill="#868e96" ${OUT}/>` +
    `<circle cx="30" cy="26" r="3.4" fill="#ffd43b" ${THIN}/>`,
  wizard:
    `<path d="M14,40 L26,12 q4,-9 14,-8 q-7,5 -4,12 L46,40 Z" fill="#6741d9" ${OUT}/>` +
    `<path d="M28,24 l1.6,3.6 3.9,.4 -2.9,2.6 .8,3.8 -3.4,-2 -3.4,2 .8,-3.8 -2.9,-2.6 3.9,-.4 z" fill="#ffd43b"/>` +
    `<ellipse cx="30" cy="40" rx="27" ry="5.5" fill="#5f3dc4" ${OUT}/>`,
  pirate:
    `<path d="M4,40 q4,-22 26,-30 q22,8 26,30 q-26,-9 -52,0 z" fill="#2b2b3a" ${OUT}/>` +
    `<circle cx="30" cy="25" r="5.2" fill="#fff"/>` +
    `<path d="M23,33 l14,6 M37,33 l-14,6" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  grad:
    `<path d="M16,26 v12 q14,8 28,0 v-12 z" fill="#2b2b3a" ${OUT}/>` +
    `<path d="M30,10 L58,22 L30,34 L2,22 Z" fill="#3b3b4f" ${OUT}/>` +
    `<path d="M30,22 L50,26 V40" fill="none" stroke="#ffd43b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="50" cy="41" r="3.2" fill="#ffd43b" ${THIN}/>`,
  crown:
    `<path d="M9,42 L5,14 L19,26 L30,6 L41,26 L55,14 L51,42 Z" fill="#ffd43b" ${OUT}/>` +
    `<rect x="9" y="35" width="42" height="8" rx="2" fill="#fab005" ${OUT}/>` +
    `<circle cx="30" cy="25" r="3.6" fill="#e03131" ${THIN}/>` +
    `<circle cx="16" cy="29" r="2.4" fill="#4dabf7"/><circle cx="44" cy="29" r="2.4" fill="#4dabf7"/>`,
};

export function hatSvg(id: string): string {
  return svg(60, 48, HAT_ART[id] ?? "");
}

/** The arrivals hatch the belt comes out of (dir 1) or the exit it leaves through (dir -1). 84 x 96 tile. */
export function hatchSvg(kind: "in" | "out", key = ""): string {
  const k = `${key}hatch${kind}`;
  const sign = kind === "in" ? "#2f9e44" : "#e03131";
  // No lettering: an arrow for the way in, an exclamation mark for the way out.
  const mark =
    kind === "in"
      ? `<path d="M33,11.5 h10 v-4.5 l9,4.5 l-9,4.5 v-4.5" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`
      : `<rect x="40" y="5.5" width="4" height="8" rx="2" fill="#fff"/><circle cx="42" cy="17" r="2.1" fill="#fff"/>`;
  let flaps = "";
  for (let i = 0; i < 5; i++) {
    flaps += `<rect x="${14 + i * 11.4}" y="34" width="10.2" height="${48 + (i % 2) * 3}" rx="2.5" fill="#343a46" ${THIN} opacity=".96"/>`;
  }
  return svg(
    84,
    96,
    `<defs><linearGradient id="${k}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ced4da"/><stop offset="1" stop-color="#868e96"/></linearGradient></defs>` +
      `<path d="M6,92 V28 q0,-14 14,-14 h44 q14,0 14,14 V92 h-10 V34 h-52 V92 z" fill="url(#${k}m)" ${OUT}/>` +
      `<rect x="16" y="34" width="52" height="56" fill="#14121c"/>` +
      flaps +
      `<rect x="22" y="1.5" width="40" height="21" rx="7" fill="${sign}" ${OUT}/>` +
      mark +
      `<circle cx="11" cy="40" r="1.8" fill="#495057"/><circle cx="73" cy="40" r="1.8" fill="#495057"/><circle cx="11" cy="84" r="1.8" fill="#495057"/><circle cx="73" cy="84" r="1.8" fill="#495057"/>`,
  );
}

/** A heart for the HUD. */
export function heartSvg(full: boolean): string {
  const fill = full ? "#f03e3e" : "#868e96";
  return svg(
    32,
    30,
    `<path d="M16,27 C3,18 2,10 5.5,6 C9,2 14,3 16,7.5 C18,3 23,2 26.5,6 C30,10 29,18 16,27 Z" fill="${fill}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" opacity="${full ? 1 : 0.55}"/>` +
      (full ? `<path d="M8.5,9 q2,-3.5 5,-2" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/>` : ""),
  );
}

/** A leaf cluster for the corners of the scene. 200 x 200 tile, growing from the bottom left corner. */
export function leavesSvg(a: string, b: string): string {
  const leaf = (rot: number, len: number, fill: string) =>
    `<g transform="rotate(${rot} 0 200)"><path d="M0,200 q${len * 0.28},-${len * 0.55} 0,-${len} q-${len * 0.28},${len * 0.45} 0,${len} z" fill="${fill}"/>` +
    `<path d="M0,196 v-${len * 0.86}" stroke="#000" stroke-opacity=".14" stroke-width="2.4" stroke-linecap="round"/></g>`;
  return svg(200, 200, leaf(8, 150, b) + leaf(34, 185, a) + leaf(58, 160, b) + leaf(80, 120, a) + leaf(20, 110, a));
}
