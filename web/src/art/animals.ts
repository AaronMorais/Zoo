// The animals, drawn as SVG. These are redraws of the 2012 sprites: the same
// cube heads, googly eyes and colours, rebuilt as vectors so they stay sharp
// on any screen. Each function returns SVG markup for a 120 x 120 tile with
// the head centred at (60, 62).

import { Rider } from "../core/defs";

export type Expression =
  /** Eyes open, no pupils. The game draws the pupils itself so they can look around. */
  | "idle"
  /** Eyes open with pupils. For menus, the icon and anything that is not animated. */
  | "full"
  | "blink"
  /** The grabbed face: eyes squeezed shut, mouth open. */
  | "flail"
  /** Half-closed eyes, as printed on the boxes. */
  | "print";

export const INK = "#1d1a2b";
const OUT = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
const THIN = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;

interface Palette {
  /** Main head colour, top and bottom of the gradient. */
  a: string;
  b: string;
  /** Second colour (ears, snout, mane). */
  c: string;
  d: string;
  /** Third colour (inner ear, trunk, muzzle). */
  e: string;
}

const PALETTES: Record<Rider, Palette> = {
  penguin: { a: "#55616d", b: "#2a3139", c: "#3b454f", d: "#1f252b", e: "#ffab1f" },
  elephant: { a: "#6aa0d6", b: "#3f6fa6", c: "#8eacd0", d: "#6f8fb8", e: "#eab0e6" },
  hippo: { a: "#cfa6f7", b: "#a877e3", c: "#9b66da", d: "#8451c6", e: "#dcbdfa" },
  lion: { a: "#ffe680", b: "#f5c431", c: "#ff9a2e", d: "#e8590c", e: "#f7c98a" },
  pig: { a: "#ffa8d6", b: "#ff74b6", c: "#ff5ea8", d: "#ec4996", e: "#ffd0e8" },
};

const GOLD: Palette = { a: "#fff3a6", b: "#ffc928", c: "#ffb300", d: "#f08c00", e: "#ffe680" };

/** Where the eyes sit and how big they are, per animal. The game needs this to place pupils. */
export const EYES: Record<Rider, { y: number; r: number; dx: number }> = {
  penguin: { y: 55, r: 12.5, dx: 11 },
  elephant: { y: 54, r: 12.5, dx: 11 },
  hippo: { y: 49, r: 12, dx: 11 },
  lion: { y: 54, r: 11, dx: 10 },
  pig: { y: 50, r: 12, dx: 11 },
};

/** Top centre of each head, where a hat sits. */
export const HAT_Y: Record<Rider, number> = { penguin: 30, elephant: 30, hippo: 29, lion: 31, pig: 29 };

function eyes(rider: Rider, expr: Expression, skin: string): string {
  const { y, r, dx } = EYES[rider];
  const lx = 60 - dx;
  const rx = 60 + dx;
  if (expr === "blink") {
    return (
      `<path d="M${lx - r + 3},${y} q${r - 3},7 ${2 * r - 6},0" fill="none" ${OUT}/>` +
      `<path d="M${rx - r + 3},${y} q${r - 3},7 ${2 * r - 6},0" fill="none" ${OUT}/>`
    );
  }
  if (expr === "flail") {
    const w = r * 0.95;
    const h = r * 0.62;
    return (
      `<path d="M${lx - w},${y - h} L${lx + w * 0.55},${y} L${lx - w},${y + h}" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<path d="M${rx + w},${y - h} L${rx - w * 0.55},${y} L${rx + w},${y + h}" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>`
    );
  }
  let out =
    `<circle cx="${lx}" cy="${y}" r="${r}" fill="#fff" ${OUT}/>` + `<circle cx="${rx}" cy="${y}" r="${r}" fill="#fff" ${OUT}/>`;
  if (expr === "full" || expr === "print") {
    const py = expr === "print" ? y + 3 : y;
    out += `<circle cx="${lx + 3}" cy="${py - 0.5}" r="${r * 0.3}" fill="${INK}"/>`;
    out += `<circle cx="${rx - 2}" cy="${py + 1.5}" r="${r * 0.3}" fill="${INK}"/>`;
  }
  if (expr === "print" || (rider === "pig" && (expr === "idle" || expr === "full"))) {
    // Heavy eyelids: grumpy on the boxes, smug on the pig.
    const lid = (cx: number) =>
      `<path d="M${cx - r},${y} A${r},${r} 0 0 1 ${cx + r},${y} L${cx + r},${y - 1.5} Q${cx},${y + 1.5} ${cx - r},${y - 1.5} Z" fill="${skin}" ${OUT}/>`;
    out += lid(lx) + lid(rx);
  }
  return out;
}

function grad(id: string, a: string, b: string): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
}

function head(id: string, x = 28, y = 30, w = 64, h = 64, rx = 18): string {
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${id})" ${OUT}/>` +
    // A soft highlight along the top edge.
    `<path d="M${x + rx * 0.7},${y + 5} h${w - rx * 1.4}" stroke="#fff" stroke-opacity=".35" stroke-width="4" stroke-linecap="round" fill="none"/>`
  );
}

function penguin(p: Palette, expr: Expression, k: string): string {
  const open = expr === "flail";
  const flipper = (s: number) => {
    const x = 60 + s * 31;
    return `<path d="M${x},64 q${s * 16},6 ${s * 15},22 q${s * -9},3 ${s * -15},-4 z" fill="url(#${k}c)" ${OUT}/>`;
  };
  return (
    `<defs>${grad(k + "h", p.a, p.b)}${grad(k + "c", p.c, p.d)}${grad(k + "w", "#ffffff", "#e8eef3")}</defs>` +
    flipper(-1) +
    flipper(1) +
    head(k + "h") +
    // The white face: two bumps on top, like the original.
    `<path d="M36,62 a13,13 0 0 1 24,-7 a13,13 0 0 1 24,7 v12 a13,13 0 0 1 -13,13 h-22 a13,13 0 0 1 -13,-13 z" fill="url(#${k}w)"/>` +
    eyes("penguin", expr, "#f4f7f9") +
    (open
      ? `<ellipse cx="60" cy="80" rx="10.5" ry="8.5" fill="${p.e}" ${OUT}/><ellipse cx="60" cy="81" rx="6.5" ry="5" fill="#d62b2b"/>`
      : `<ellipse cx="60" cy="78" rx="11" ry="6.5" fill="${p.e}" ${OUT}/><path d="M51,78.5 q9,3 18,0" fill="none" stroke="#b86a00" stroke-width="1.6" stroke-linecap="round"/>`)
  );
}

function elephant(p: Palette, expr: Expression, k: string): string {
  const open = expr === "flail";
  const ear = (s: number) => {
    const x = s < 0 ? 9 : 81;
    const ix = s < 0 ? 14 : 87;
    return (
      `<rect x="${x}" y="24" width="30" height="46" rx="11" fill="url(#${k}c)" ${OUT}/>` +
      `<rect x="${ix}" y="30" width="19" height="33" rx="8" fill="${p.e}"/>`
    );
  };
  const tusk = (s: number) =>
    `<path d="M${60 + s * 12},77 q${s * 9},1 ${s * 11},11 q${s * -9},0 ${s * -13},-6 z" fill="#fff" ${THIN}/>`;
  return (
    `<defs>${grad(k + "h", p.a, p.b)}${grad(k + "c", p.c, p.d)}</defs>` +
    ear(-1) +
    ear(1) +
    head(k + "h") +
    tusk(-1) +
    tusk(1) +
    // The trunk hangs below the head.
    `<path d="M50,73 q10,-6 20,0 l-3,${open ? 22 : 27} q-7,8 -14,0 z" fill="url(#${k}c)" ${OUT}/>` +
    `<path d="M54,82 h12 M54.5,88 h11 M55,94 h10" stroke="${INK}" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round" fill="none"/>` +
    eyes("elephant", expr, p.a)
  );
}

function hippo(p: Palette, expr: Expression, k: string): string {
  const open = expr === "flail";
  const ear = (s: number) =>
    `<circle cx="${60 + s * 21}" cy="30" r="7.5" fill="url(#${k}h)" ${OUT}/><circle cx="${60 + s * 21}" cy="30.5" r="3.2" fill="${p.d}"/>`;
  const cheek = (s: number) => `<circle cx="${60 + s * 33}" cy="77" r="9" fill="${p.e}" ${OUT}/>`;
  const dots = (s: number) =>
    `<circle cx="${60 + s * 19}" cy="82" r="1.5" fill="${INK}"/><circle cx="${60 + s * 15}" cy="85.5" r="1.5" fill="${INK}"/><circle cx="${60 + s * 21}" cy="86.5" r="1.5" fill="${INK}"/>`;
  return (
    `<defs>${grad(k + "h", p.a, p.b)}${grad(k + "c", p.c, p.d)}</defs>` +
    ear(-1) +
    ear(1) +
    cheek(-1) +
    cheek(1) +
    head(k + "h") +
    `<rect x="34" y="61" width="52" height="31" rx="12" fill="url(#${k}c)" ${OUT}/>` +
    (open
      ? `<ellipse cx="60" cy="84" rx="12" ry="6" fill="#7a1f3d" ${THIN}/><ellipse cx="60" cy="87" rx="7" ry="2.6" fill="#ff7a9a"/>` +
        `<ellipse cx="52" cy="68.5" rx="3.6" ry="4" fill="${INK}"/><ellipse cx="68" cy="68.5" rx="3.6" ry="4" fill="${INK}"/>`
      : `<ellipse cx="52" cy="72" rx="4" ry="5" fill="${INK}"/><ellipse cx="68" cy="72" rx="4" ry="5" fill="${INK}"/>` + dots(-1) + dots(1)) +
    eyes("hippo", expr, p.a)
  );
}

function lion(p: Palette, expr: Expression, k: string): string {
  const open = expr === "flail";
  // The mane: two spiky rings, one turned half a step, like the original sunburst.
  const star = (rot: number, outer: number, inner: number, fill: string) => {
    const n = 12;
    let d = "";
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (Math.PI * i) / n + rot;
      d += `${i === 0 ? "M" : "L"}${(60 + Math.cos(a) * r).toFixed(1)},${(62 + Math.sin(a) * r).toFixed(1)}`;
    }
    return `<path d="${d}Z" fill="${fill}" ${OUT}/>`;
  };
  const ear = (s: number) =>
    `<circle cx="${60 + s * 21}" cy="33" r="8" fill="url(#${k}h)" ${OUT}/><circle cx="${60 + s * 21}" cy="33.5" r="3.6" fill="${p.e}"/>`;
  return (
    `<defs>${grad(k + "h", p.a, p.b)}</defs>` +
    star(0, 50, 39, p.d) +
    star(Math.PI / 12, 47, 38, p.c) +
    ear(-1) +
    ear(1) +
    head(k + "h", 31, 33, 58, 58, 17) +
    `<rect x="45" y="66" width="30" height="${open ? 23 : 21}" rx="9" fill="${p.e}" ${OUT}/>` +
    `<path d="M54.5,69.5 h11 q1.5,0 0.6,1.6 l-4.2,5 q-1.9,1.6 -3.8,0 l-4.2,-5 q-0.9,-1.6 0.6,-1.6 z" fill="#5a3620"/>` +
    (open
      ? `<ellipse cx="60" cy="82.5" rx="7" ry="4.6" fill="#7a1f3d" ${THIN}/>`
      : `<path d="M60,77 v4 M54,83 q3,2.5 6,-2 q3,4.5 6,2" fill="none" stroke="#5a3620" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`) +
    eyes("lion", expr, p.a)
  );
}

function pig(p: Palette, expr: Expression, k: string): string {
  const open = expr === "flail";
  const ear = (s: number) =>
    `<path d="M${60 + s * 27},40 L${60 + s * 24},14 L${60 + s * 7},31 Z" fill="url(#${k}h)" ${OUT}/>` +
    `<path d="M${60 + s * 23.5},34 L${60 + s * 22},21 L${60 + s * 13},30 Z" fill="${p.e}"/>`;
  const cheek = (s: number) => `<circle cx="${60 + s * 33}" cy="75" r="8.5" fill="${p.a}" ${OUT}/>`;
  return (
    `<defs>${grad(k + "h", p.a, p.b)}${grad(k + "c", p.c, p.d)}</defs>` +
    ear(-1) +
    ear(1) +
    cheek(-1) +
    cheek(1) +
    head(k + "h") +
    (open ? `<path d="M53,88 q7,12 14,0 z" fill="#ff4d6d" ${THIN}/>` : "") +
    `<rect x="42" y="63" width="36" height="25" rx="11" fill="url(#${k}c)" ${OUT}/>` +
    `<ellipse cx="53" cy="75.5" rx="3.6" ry="4.8" fill="#6e1b45"/><ellipse cx="67" cy="75.5" rx="3.6" ry="4.8" fill="#6e1b45"/>` +
    eyes("pig", expr, p.a)
  );
}

const DRAW: Record<Rider, (p: Palette, e: Expression, k: string) => string> = { penguin, elephant, hippo, lion, pig };

/** The inside of an animal tile (no <svg> wrapper), so it can be nested in other art. */
export function animalBody(rider: Rider, expr: Expression, gold = false, key = ""): string {
  const k = `${key}${rider}${gold ? "g" : ""}${expr}`;
  let pal = PALETTES[rider];
  if (gold) pal = rider === "penguin" ? { ...GOLD, e: "#ff9d00" } : GOLD;
  return DRAW[rider](pal, expr, k);
}

/** A whole animal tile as a standalone SVG. */
export function animalSvg(rider: Rider, expr: Expression, gold = false, key = ""): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">${animalBody(rider, expr, gold, key)}</svg>`;
}
