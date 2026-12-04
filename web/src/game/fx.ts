// Small moving things that make the game feel alive: particles, score
// popups, banners, screen shake.
//
// Popups and the banner are words, and words on top of words cannot be read. So they
// are kept off each other here. The banner has the middle of the screen to itself: a
// popup that would land on it stops just under it instead, and takes the place of any
// popup already stopped there. A popup that lands on floating popups takes its place,
// and the ones already there move up out of its way.

import { STAGE_W } from "../core/geom";

export type Shape = "star" | "dot" | "rect" | "spark" | "heart" | "drop";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  t: number;
  life: number;
  size: number;
  rot: number;
  spin: number;
  color: string;
  shape: Shape;
}

export interface Popup {
  text: string;
  /** Where it appeared. Where it is now is `at()`. */
  x: number;
  y: number;
  t: number;
  life: number;
  size: number;
  color: string;
  /** Half its width and half its height, outline included. */
  hw: number;
  hh: number;
  /** How far it has floated up. */
  rise: number;
  /** How far it has been moved out of the way so far, and how far it is going. Down is positive. */
  moved: number;
  move: number;
  /** Stopped: under the banner, or put somewhere to stay. It does not float, and nothing moves it. */
  tucked: boolean;
  /** Giving its place to a newer popup. It fades out at once and is in nobody's way. */
  leaving: boolean;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Where the banner is drawn, and how big its two lines are. The view draws from the same numbers. */
export const BANNER = { x: STAGE_W / 2, y: 138, size: 46, subDrop: 38, subSize: 20 };
/** Stage units a second that a popup floats up. */
const FLOAT = 36;
/** The least room between two callouts. */
const ROOM = 3;

export interface Banner {
  text: string;
  sub: string;
  t: number;
  life: number;
  color: string;
}

export class Fx {
  particles: Particle[] = [];
  popups: Popup[] = [];
  banner: Banner | null = null;
  /** The room the banner takes up, while there is one. */
  private room: Box | null = null;
  shake = 0;
  flash = 0;
  flashColor = "240,62,62";
  time = 0;

  burst(x: number, y: number, n: number, colors: string[], shape: Shape, speed = 160, size = 7, life = 0.6, g = 380): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.35,
        g,
        t: 0,
        life: life * (0.7 + Math.random() * 0.6),
        size: size * (0.6 + Math.random() * 0.8),
        rot: Math.random() * 6.28,
        spin: (Math.random() - 0.5) * 12,
        color: colors[(Math.random() * colors.length) | 0],
        shape,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  /** How wide a line of text is on the stage. The view replaces this with a real measurement. */
  measure: (text: string, size: number, weight: number) => number = (text, size) => text.length * size * 0.6;

  /** A few words that pop up at a spot and float away. `floats` false keeps them where they appeared. */
  popup(text: string, x: number, y: number, color = "#ffffff", size = 22, life = 0.9, floats = true): void {
    const hw = this.measure(text, size, 700) / 2 + size * 0.13;
    const p: Popup = { text, x: Math.max(hw + 6, Math.min(STAGE_W - hw - 6, x)), y, t: 0, life, size, color, hw, hh: size * 0.56, rise: 0, moved: 0, move: 0, tucked: !floats, leaving: false };
    if ((this.room !== null && overlap(boxOf(p), this.room)) || !floats) this.tuck(p);
    else this.clearAbove(p);
    this.popups.push(p);
    if (this.popups.length > 40) this.popups.shift();
  }

  /** The big announcement in the middle: a round, a streak, a power-up. */
  show(text: string, sub = "", color = "#c2409f", life = 1.5): void {
    this.banner = { text, sub, t: 0, life, color };
    const half = Math.max(this.measure(text, BANNER.size, 700) + 12, sub ? this.measure(sub, BANNER.subSize, 600) + 5 : 0) / 2;
    const bottom = sub ? BANNER.y + BANNER.subDrop + BANNER.subSize * 0.56 + 2.5 : BANNER.y + BANNER.size * 0.56 + 6;
    this.room = { left: BANNER.x - half, right: BANNER.x + half, top: BANNER.y - 8 - BANNER.size * 0.56 - 6, bottom };
    this.makeRoom();
  }

  /** Popups on the banner step down under it, highest first so that they keep their order. */
  private makeRoom(): void {
    const room = this.room;
    if (!room) return;
    const inWay = this.popups.filter((p) => !p.tucked && !p.leaving && overlap(boxOf(p), room)).sort((a, b) => boxOf(a).top - boxOf(b).top);
    for (const p of inWay) this.tuck(p);
  }

  /** Stops a popup, clear of the banner. Any popup already stopped in that spot gives it up. */
  private tuck(p: Popup): void {
    p.tucked = true;
    let me = boxOf(p);
    if (this.room && overlap(me, this.room)) {
      p.move += this.room.bottom + ROOM - me.top;
      me = boxOf(p);
    }
    for (const q of this.popups) {
      if (q === p || q.leaving || !overlap(boxOf(q), me)) continue;
      q.leaving = true;
      q.life = Math.min(q.life, q.t + 0.1);
    }
  }

  /** Moves the popups that `p` would land on up out of its way, and whatever they would then land on. */
  private clearAbove(p: Popup): void {
    const settled = [p];
    for (let i = 0; i < settled.length && i < 40; i++) {
      const under = boxOf(settled[i]);
      for (const q of this.popups) {
        if (q.tucked || q.leaving || settled.includes(q)) continue;
        const box = boxOf(q);
        if (!overlap(box, under)) continue;
        q.move -= box.bottom - (under.top - ROOM);
        settled.push(q);
      }
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (const p of this.particles) {
      p.t += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    this.particles = this.particles.filter((p) => p.t < p.life);
    for (const p of this.popups) {
      p.t += dt;
      if (!p.tucked) p.rise += FLOAT * dt;
      p.moved += (p.move - p.moved) * Math.min(1, dt * 40);
    }
    this.popups = this.popups.filter((p) => p.t < p.life);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.life) this.banner = null;
    }
    if (!this.banner) this.room = null;
    // A popup that has floated up as far as the banner stops there.
    else this.makeRoom();
    this.shake = Math.max(0, this.shake - dt * 26);
    this.flash = Math.max(0, this.flash - dt * 2.6);
  }

  clear(): void {
    this.particles = [];
    this.popups = [];
    this.banner = null;
    this.room = null;
    this.shake = 0;
    this.flash = 0;
  }
}

/** Where a popup is drawn right now. */
export function at(p: Popup): { x: number; y: number } {
  return { x: p.x, y: p.y - p.rise + p.moved };
}

/** The room a popup takes up once it has finished moving out of the way. */
function boxOf(p: Popup): Box {
  const y = p.y - p.rise + p.move;
  return { left: p.x - p.hw, right: p.x + p.hw, top: y - p.hh, bottom: y + p.hh };
}

function overlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export const FONT = 'Fredoka, "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif';

/** Text with a thick dark outline, the look of the numbers on the 2012 boxes. */
export function outlined(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  stroke = "#1d1a2b",
  weight = 700,
  strokeWidth = size * 0.2,
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, size: number): void {
  switch (shape) {
    case "dot":
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "rect":
      ctx.fillRect(-size * 0.6, -size * 0.4, size * 1.2, size * 0.8);
      break;
    case "spark":
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.fill();
      break;
    case "drop":
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.8, size * 0.2, 0, size * 0.7);
      ctx.quadraticCurveTo(-size * 0.8, size * 0.2, 0, -size);
      ctx.fill();
      break;
    case "heart": {
      const s = size / 16;
      ctx.beginPath();
      ctx.moveTo(0, 11 * s);
      ctx.bezierCurveTo(-13 * s, 2 * s, -14 * s, -6 * s, -10.5 * s, -10 * s);
      ctx.bezierCurveTo(-7 * s, -14 * s, -2 * s, -13 * s, 0, -8.5 * s);
      ctx.bezierCurveTo(2 * s, -13 * s, 7 * s, -14 * s, 10.5 * s, -10 * s);
      ctx.bezierCurveTo(14 * s, -6 * s, 13 * s, 2 * s, 0, 11 * s);
      ctx.fill();
      break;
    }
    case "star": {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? size : size * 0.45;
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}
