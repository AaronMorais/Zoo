// Draws the game and gives it its feel. The sim says what happened; this
// file decides how it looks, sounds and feels in the hand.

import { DepotDef, POWER_INFO, Rider, STREAK_WORDS, Species, TUNING, ThemeId, streakMultiplier } from "../core/defs";
import { BeltPath, STAGE_H, STAGE_W, Vec2, clamp, lerp } from "../core/geom";
import { fmt } from "../core/profile";
import { Animal, GameEvent, GameSim } from "../core/sim";
import { EYES, HAT_Y, INK } from "../art/animals";
import { GameAudio } from "./audio";
import { BANNER, FONT, Fx, at as popupAt, drawShape, outlined } from "./fx";
import { native } from "./native";
import { SpriteBank } from "./sprites";

const ANIMAL_W = 108;
const BOX_W = 128;
const K = ANIMAL_W / 120;

const SPECIES_COLORS: Record<Rider, string[]> = {
  penguin: ["#ffffff", "#55616d", "#ffab1f"],
  lion: ["#ffe680", "#ff9a2e", "#e8590c"],
  hippo: ["#cfa6f7", "#9b66da", "#ffffff"],
  elephant: ["#6aa0d6", "#eab0e6", "#ffffff"],
  pig: ["#ffa8d6", "#ff5ea8", "#ffffff"],
};

interface Theme {
  floorA: string;
  floorB: string;
  line: string;
  zone: string;
  zoneLine: string;
  vignette: string;
  paw: string;
  dark: boolean;
}

export const THEMES: Record<ThemeId, Theme> = {
  day: {
    floorA: "#f1f6f8",
    floorB: "#d9e5eb",
    line: "rgba(40,70,90,.07)",
    zone: "rgba(255,255,255,.6)",
    zoneLine: "#fcc419",
    vignette: "rgba(70,110,130,.22)",
    paw: "rgba(40,70,90,.07)",
    dark: false,
  },
  sunset: {
    floorA: "#ffeeda",
    floorB: "#f6c9a4",
    line: "rgba(130,60,20,.08)",
    zone: "rgba(255,255,255,.5)",
    zoneLine: "#ff922b",
    vignette: "rgba(200,80,50,.28)",
    paw: "rgba(130,60,20,.08)",
    dark: false,
  },
  night: {
    floorA: "#414b7c",
    floorB: "#262c52",
    line: "rgba(255,255,255,.055)",
    zone: "rgba(255,255,255,.1)",
    zoneLine: "#fcc419",
    vignette: "rgba(4,6,30,.55)",
    paw: "rgba(255,255,255,.05)",
    dark: true,
  },
};

type Out =
  | { kind: "box"; t: number; dur: number; x0: number; y0: number; x1: number; y1: number; slot: number }
  | { kind: "toss"; t: number; dur: number; x0: number; y0: number; vx: number; vy: number; spin: number }
  | { kind: "exit"; t: number; dur: number; x0: number; y0: number; dx: number; dy: number };

interface AnimalView {
  id: number;
  rider: Rider;
  gold: boolean;
  x: number;
  y: number;
  held: boolean;
  /** 0 on the belt, 1 fully lifted. */
  lift: number;
  age: number;
  blinkIn: number;
  blinking: number;
  lookX: number;
  lookY: number;
  wobble: number;
  scared: boolean;
  overdue: boolean;
  hat: string | null;
  out: Out | null;
  /** A short hop when put back on the belt. */
  hop: number;
  belt: number;
  /** After a release: 1 at the spot it was dropped, easing to 0 on its seat. */
  blend: number;
  fromX: number;
  fromY: number;
  /** Just picked up: how far the drawing still is from the finger. Shrinks to nothing in a blink. */
  offX: number;
  offY: number;
  /** Which way it swings as it is carried, from how fast the finger is moving. */
  swing: number;
  seen: number;
}

interface BoxView {
  bounce: number;
  shake: number;
  hover: number;
  numPop: number;
  shown: number;
  /** The closed box flying away after shipping. */
  ship: { t: number; perfect: boolean; species: Species } | null;
  burst: number;
}

export interface Insets {
  l: number;
  t: number;
  r: number;
  b: number;
}

export class GameView {
  readonly fx = new Fx();
  sim: GameSim | null = null;
  hat = "none";
  theme: ThemeId = "day";

  cssW = 0;
  cssH = 0;
  dpr = 1;
  /** CSS pixels per stage unit, and where the stage's top left corner sits. */
  scale = 1;
  ox = 0;
  oy = 0;
  /** Upper limit on the device pixel ratio. Lowered if the device struggles. */
  maxDpr = 3;

  private ctx: CanvasRenderingContext2D;
  private bg: HTMLCanvasElement | null = null;
  private avs = new Map<number, AnimalView>();
  private outs: AnimalView[] = [];
  private bvs: BoxView[] = [];
  private tread = 0;
  private count: { n: number; t: number } | null = null;
  private frost = 0;
  private gold = 0;
  private alarm = 0;
  private time = 0;
  private spritePx = 0;
  private stamp = 0;
  /** How far ahead of the sim the belt is drawn this frame, in stage units. */
  private lead = 0;
  /** Where the canvas sits on the page. */
  pageX = 0;
  pageY = 0;
  /** The whole-canvas pixel budget. Past this the picture is drawn a little softer rather than slower. */
  pixelBudget = 6_000_000;
  /** No pause button while the game plays itself. */
  demo = false;
  /** The frame rate readout from the hidden menu. Empty when it is off. */
  meterText = "";
  private hud = { score: -1, multPop: 0, lostAt: -1, lostT: 0, gainT: 0, hearts: -1 };
  private tip: { text: string; t: number; life: number } | null = null;
  private edges = new Map<string, HTMLCanvasElement>();

  constructor(
    private canvas: HTMLCanvasElement,
    private sprites: SpriteBank,
    private audio: GameAudio,
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas is not available");
    this.ctx = ctx;
    // Callouts are kept off each other by their real width, in the font they are drawn in.
    this.fx.measure = (text, size, weight) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      return ctx.measureText(text).width;
    };
  }

  // ---- Layout ------------------------------------------------------------

  /** Fits the stage inside the safe part of the screen. Returns a promise for when the art is sharp again. */
  resize(cssW: number, cssH: number, safe: Insets): Promise<void> {
    this.cssW = cssW;
    this.cssH = cssH;
    const fit = Math.sqrt(this.pixelBudget / Math.max(1, cssW * cssH));
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, this.maxDpr, fit));
    const w = Math.max(1, Math.round(cssW * this.dpr));
    const h = Math.max(1, Math.round(cssH * this.dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const availW = Math.max(100, cssW - safe.l - safe.r);
    const availH = Math.max(50, cssH - safe.t - safe.b);
    // The belt's hatches poke 20 units past each side of the stage. A phone's
    // safe areas leave room for them. A plain window has to make some.
    this.scale = Math.min(availW / STAGE_W, cssW / (STAGE_W + 40), availH / STAGE_H, 2.4);
    this.ox = safe.l + (availW - STAGE_W * this.scale) / 2;
    this.oy = safe.t + (availH - STAGE_H * this.scale) / 2;
    this.bg = null;
    const px = Math.round(this.scale * this.dpr * 1.1 * 100) / 100;
    if (Math.abs(px - this.spritePx) / Math.max(px, 0.01) > 0.04) {
      this.spritePx = px;
      return this.sprites.render(px);
    }
    return Promise.resolve();
  }

  /** Converts a point on the page to stage units. */
  toStage(clientX: number, clientY: number): Vec2 {
    return { x: (clientX - this.pageX - this.ox) / this.scale, y: (clientY - this.pageY - this.oy) / this.scale };
  }

  /** Where a stage point is on the page, for the HTML layer. */
  toPage(x: number, y: number): Vec2 {
    return { x: this.pageX + this.ox + x * this.scale, y: this.pageY + this.oy + y * this.scale };
  }

  /** True if a touch at this stage point is on the pause button. The corner is generous. */
  hitPause(p: Vec2): boolean {
    return !this.demo && p.x < 56 && p.y < 54;
  }

  /** A one-line hint that slides in under the HUD. */
  showTip(text: string, seconds = 4.6): void {
    this.tip = { text, t: 0, life: seconds };
  }

  hideTip(): void {
    if (this.tip && this.tip.t < this.tip.life - 0.25) this.tip.t = this.tip.life - 0.25;
  }

  // ---- Lifecycle ---------------------------------------------------------

  attach(sim: GameSim, hat: string): void {
    this.sim = sim;
    this.hat = hat;
    this.theme = sim.depot.theme;
    this.avs.clear();
    this.outs = [];
    this.bvs = sim.boxes.map((b) => ({
      bounce: 0,
      shake: 0,
      hover: 0,
      numPop: 0,
      shown: b.capacity - b.count,
      ship: null,
      burst: 0,
    }));
    this.fx.clear();
    this.hud = { score: -1, multPop: 0, lostAt: -1, lostT: 0, gainT: 0, hearts: sim.hearts };
    this.tip = null;
    this.count = null;
    this.frost = 0;
    this.gold = 0;
    this.alarm = 0;
    this.bg = null;
  }

  detach(): void {
    this.sim = null;
    this.avs.clear();
    this.outs = [];
    this.fx.clear();
  }

  private makeView(a: Animal): AnimalView {
    return {
      id: a.id,
      rider: a.rider,
      gold: a.gold,
      x: a.x,
      y: a.y,
      held: false,
      lift: 0,
      age: 0,
      blinkIn: 0.6 + Math.random() * 3,
      blinking: 0,
      lookX: 0,
      lookY: 0,
      wobble: Math.random() * 6.28,
      scared: false,
      overdue: false,
      hat: this.hat !== "none" && a.rider !== "pig" ? this.hat : null,
      out: null,
      hop: 0,
      belt: a.belt,
      blend: 0,
      fromX: a.x,
      fromY: a.y,
      offX: 0,
      offY: 0,
      swing: 0,
      seen: 0,
    };
  }

  // ---- Events ------------------------------------------------------------

  /** Reacts to what the sim just did: animation, particles, sound and haptics. */
  handle(events: GameEvent[]): void {
    const sim = this.sim;
    if (!sim) return;
    for (const e of events) {
      switch (e.type) {
        case "countdown":
          this.count = { n: e.n, t: 0 };
          this.audio.sfx(e.n === 0 ? "go" : "count");
          native.haptic(e.n === 0 ? "medium" : "light");
          break;
        case "roundStart":
          if (e.round > 1) {
            this.fx.show(`ROUND ${e.round}`, "", "#c2409f", 1.3);
            this.audio.sfx("round");
          }
          this.audio.setMusicRate(1 + Math.min(0.12, (e.round - 1) * 0.008));
          break;
        case "roundClear":
          this.fx.show(e.flawless ? "PERFECT ROUND!" : "ROUND CLEAR!", `+${fmt(e.bonus)}`, e.flawless ? "#f08c00" : "#2f9e44", 1.5);
          this.audio.sfx(e.flawless ? "perfect" : "mission");
          if (e.flawless) this.fx.burst(STAGE_W / 2, 150, 26, ["#ffd43b", "#ff922b", "#ffffff", "#c2409f"], "star", 260, 9, 1);
          break;
        case "grab": {
          const v = this.avs.get(e.id);
          if (v) {
            const a = sim.animals.find((x) => x.id === e.id);
            if (a && !v.held) {
              // Start from where it was drawn, so the pick-up is a quick hop and not a jump cut.
              v.offX = v.x - a.x;
              v.offY = v.y - a.y;
            }
            v.held = true;
            this.audio.sfx("grab", 1, v.rider);
          }
          native.haptic("light");
          break;
        }
        case "release": {
          const v = this.avs.get(e.id);
          if (v) {
            v.held = false;
            v.hop = 1;
            v.blend = 1;
            v.fromX = v.x;
            v.fromY = v.y;
          }
          this.audio.sfx("release");
          break;
        }
        case "seatLost": {
          const v = this.avs.get(e.id);
          if (v) v.overdue = true;
          native.haptic("warning");
          break;
        }
        case "boxed": {
          const b = sim.boxes[e.slot];
          const v = this.take(e.id);
          if (v) {
            v.out = { kind: "box", t: 0, dur: 0.17, x0: v.x, y0: v.y, x1: b.x, y1: b.y - 14, slot: e.slot };
            this.outs.push(v);
          }
          const bv = this.bvs[e.slot];
          bv.numPop = 1;
          // Off the box's shoulder, so that shipping the box a moment later has the space above it to itself.
          this.fx.popup(`+${fmt(e.points)}`, b.x + 58, b.y - 40, e.gold ? "#ffd43b" : "#ffffff", e.gold ? 26 : 20);
          this.audio.sfx("boxed", 1 + Math.min(sim.streak, 30) * 0.012);
          if (e.gold) this.audio.sfx("gold");
          native.haptic(e.full ? "rigid" : "light");
          break;
        }
        case "wrongBox":
        case "pigBoxed":
        case "overfill": {
          const b = sim.boxes[e.slot];
          const v = this.take(e.id);
          if (v) {
            const dir = b.x < STAGE_W / 2 ? -1 : 1;
            v.out = {
              kind: "toss",
              t: 0,
              dur: 1.1,
              x0: b.x,
              y0: b.y - 20,
              vx: dir * (80 + Math.random() * 120),
              vy: -430,
              spin: dir * (5 + Math.random() * 4),
            };
            v.held = true;
            this.outs.push(v);
          }
          const bv = this.bvs[e.slot];
          bv.shake = 1;
          if (e.type === "overfill") {
            bv.burst = 1;
            this.fx.burst(b.x, b.y, 22, ["#e9bd84", "#c88d50", "#f1cf9d", "#a8713a"], "rect", 300, 12, 0.8, 700);
          }
          const label = e.type === "pigBoxed" ? "NOT THE PIG!" : e.type === "overfill" ? "TOO FULL!" : "WRONG BOX!";
          this.fx.popup(label, b.x, b.y - 62, "#ff6b6b", 22, 1.2);
          this.audio.sfx("wrong");
          if (e.type === "pigBoxed") this.audio.sfx("pig");
          break;
        }
        case "escaped":
        case "goldMissed":
        case "pigPassed": {
          const v = this.take(e.id);
          const path = v ? (sim.paths[v.belt] ?? null) : null;
          if (v && path) {
            const end = path.pointAt(path.length);
            const d = path.tangentAt(path.length);
            v.out = { kind: "exit", t: 0, dur: 0.28, x0: v.held ? v.x : end.x, y0: v.held ? v.y : end.y, dx: d.x * 46, dy: d.y * 46 };
            if (v.held) v.out = { kind: "toss", t: 0, dur: 0.9, x0: v.x, y0: v.y, vx: 0, vy: 60, spin: 3 };
            this.outs.push(v);
            if (e.type === "pigPassed") {
              this.fx.popup(`+${fmt(e.points)}`, end.x - d.x * 30, end.y - 46, "#ffa8d6", 20);
              this.audio.sfx("pig");
            } else if (e.type === "escaped") {
              this.audio.sfx("escape");
              this.fx.popup(e.forgiven ? "PHEW!" : "IT GOT AWAY!", end.x - d.x * 40, end.y - 50, e.forgiven ? "#ffffff" : "#ff6b6b", 20, 1.1);
            }
          }
          break;
        }
        case "ship": {
          const b = sim.boxes[e.slot];
          const bv = this.bvs[e.slot];
          bv.ship = { t: 0, perfect: e.perfect, species: e.species };
          bv.hover = 0;
          if (e.auto) {
            // A Hippo Stomp ships every box at once, and the banner says so. One shout
            // a box on top of that is a pile of words, so each box just shows its points,
            // right where it stood.
            this.fx.popup(`+${fmt(e.points)}`, b.x, b.y - 4, "#ffffff", 24, 1.2, false);
            this.fx.burst(b.x, b.y - 10, 16, ["#ffd43b", "#ffffff", ...SPECIES_COLORS[e.species]], "star", 240, 8, 0.8);
            this.audio.sfx("perfect");
            native.haptic("success");
          } else if (e.perfect) {
            this.fx.popup("PERFECT PACK!", b.x, b.y - 70, "#ffd43b", 24, 1.2);
            this.fx.popup(`+${fmt(e.points)}`, b.x, b.y - 44, "#ffffff", 24, 1.1);
            this.fx.burst(b.x, b.y - 10, 16, ["#ffd43b", "#ffffff", ...SPECIES_COLORS[e.species]], "star", 240, 8, 0.8);
            this.audio.sfx("perfect");
            native.haptic("success");
          } else {
            this.fx.popup(`+${fmt(e.points)}`, b.x, b.y - 50, "#ffffff", 20);
            native.haptic("medium");
          }
          this.audio.sfx("ship");
          break;
        }
        case "boxArrive": {
          const b = sim.boxes[e.slot];
          const bv = this.bvs[e.slot];
          bv.bounce = 1;
          bv.shown = b.capacity - b.count;
          bv.numPop = 1;
          this.fx.burst(b.x, b.y + 40, 6, ["rgba(120,130,140,.5)"], "dot", 70, 10, 0.4, 0);
          this.audio.sfx("arrive");
          break;
        }
        case "emptyTap":
          this.bvs[e.slot].shake = 0.6;
          this.audio.sfx("empty");
          break;
        case "heartLost":
          this.hud.lostT = 0.5;
          this.fx.shake = 9;
          this.fx.flash = 1;
          this.fx.flashColor = "240,62,62";
          this.audio.sfx("heartLost");
          native.haptic("error");
          break;
        case "heartGained":
          this.hud.gainT = 0.45;
          this.fx.burst(STAGE_W / 2, 150, 14, ["#f03e3e", "#ff8787", "#ffffff"], "heart", 220, 13, 1, 200);
          this.audio.sfx("heartGain");
          native.haptic("success");
          break;
        case "streak":
          if (e.up) {
            this.hud.multPop = 0.35;
            this.fx.show(STREAK_WORDS[e.mult - 1] ?? "", `x${e.mult} MULTIPLIER`, "#f08c00", 1.1);
            this.audio.sfx("streakUp", 1 + (e.mult - 2) * 0.12);
            native.haptic("medium");
          }
          break;
        case "powerStart": {
          const info = POWER_INFO[e.power];
          this.fx.show(`${info.name.toUpperCase()}!`, info.text, e.power === "freeze" ? "#1c7ed6" : e.power === "heart" ? "#e03131" : "#f08c00", 1.6);
          if (e.power === "freeze") this.audio.sfx("freeze");
          if (e.power === "roar") this.audio.sfx("roar");
          if (e.power === "fresh") this.audio.sfx("fresh");
          break;
        }
        case "bonus":
          this.fx.popup(`${e.label} +${fmt(e.points)}`, STAGE_W / 2, 190, "#ffd43b", 24, 1.3);
          break;
        case "gameOver":
          this.audio.sfx("gameover");
          this.fx.shake = 12;
          break;
        default:
          break;
      }
    }
  }

  private take(id: number): AnimalView | null {
    const v = this.avs.get(id);
    if (!v) return null;
    this.avs.delete(id);
    return v;
  }

  // ---- Per-frame update ----------------------------------------------------

  /**
   * `lead` is the slice of time the sim has not caught up on yet (it moves in
   * fixed steps). Belt riders are drawn that much further along, so they glide
   * at any frame rate.
   */
  update(dt: number, lead = 0): void {
    const sim = this.sim;
    this.time += dt;
    this.fx.update(dt);
    if (this.count) {
      this.count.t += dt;
      if (this.count.t > 0.8) this.count = null;
    }
    if (!sim) return;

    const hud = this.hud;
    if (hud.score < 0) hud.score = sim.score;
    else if (hud.score !== sim.score) {
      // Roll the score up rather than snapping, so big payouts feel big.
      const gap = sim.score - hud.score;
      hud.score = Math.abs(gap) < 3 ? sim.score : Math.round(hud.score + gap * Math.min(1, dt * 13) + Math.sign(gap));
      if ((gap > 0 && hud.score > sim.score) || (gap < 0 && hud.score < sim.score)) hud.score = sim.score;
    }
    hud.multPop = Math.max(0, hud.multPop - dt);
    hud.lostT = Math.max(0, hud.lostT - dt);
    hud.gainT = Math.max(0, hud.gainT - dt);
    hud.hearts = sim.hearts;
    if (this.tip) {
      this.tip.t += dt;
      if (this.tip.t >= this.tip.life) this.tip = null;
    }

    this.tread += sim.speed * dt;
    this.frost = lerp(this.frost, sim.freeze > 0 ? 1 : 0, Math.min(1, dt * 6));
    this.gold = lerp(this.gold, sim.roar > 0 ? 1 : 0, Math.min(1, dt * 6));

    // Follow the sim's animals.
    let alarm = 0;
    const stamp = ++this.stamp;
    this.lead = sim.over ? 0 : sim.speed * lead;
    for (const a of sim.animals) {
      let v = this.avs.get(a.id);
      if (!v) {
        v = this.makeView(a);
        this.avs.set(a.id, v);
      }
      v.seen = stamp;
      v.age += dt;
      v.held = a.held;
      v.overdue = a.overdue;
      const path = sim.paths[a.belt];
      if (a.held) {
        // In the hand it goes exactly where the finger goes. Weight is shown by
        // the swing, never by lagging behind.
        const k = Math.pow(0.5, dt / 0.028);
        v.offX *= k;
        v.offY *= k;
        const nx = a.x + v.offX;
        const ny = a.y + v.offY;
        const vx = dt > 0 ? (nx - v.x) / dt : 0;
        v.swing = lerp(v.swing, clamp(-vx / 1400, -0.38, 0.38), Math.min(1, dt * 14));
        v.x = nx;
        v.y = ny;
        v.blend = 0;
      } else {
        v.swing = 0;
        const seat = this.lead > 0 && !a.overdue ? path.pointAt(Math.min(path.length, a.s + this.lead)) : a;
        if (v.blend > 0) {
          // Just let go: glide from where it was dropped back onto its seat.
          v.blend = Math.max(0, v.blend - dt / 0.16);
          const k = v.blend * v.blend;
          v.x = lerp(seat.x, v.fromX, k);
          v.y = lerp(seat.y, v.fromY, k);
        } else {
          v.x = seat.x;
          v.y = seat.y;
        }
      }
      v.lift = lerp(v.lift, a.held ? 1 : 0, Math.min(1, dt * 22));
      v.hop = Math.max(0, v.hop - dt * 4);
      const left = path.length - a.s;
      v.scared = !a.held && a.rider !== "pig" && !a.gold && left < 150;
      if (v.scared) alarm = Math.max(alarm, 1 - left / 150);
      // Eyes: look at the finger's target box when held, at home otherwise, at the exit when scared.
      let tx = 0;
      let ty = 0;
      if (v.scared) {
        const end = path.pointAt(path.length);
        tx = end.x - v.x;
        ty = end.y - v.y;
      } else if (a.rider !== "pig") {
        for (const b of sim.boxes) {
          if (b.species === a.rider) {
            tx = b.x - v.x;
            ty = b.y - v.y;
            break;
          }
        }
      } else {
        const d = path.tangentAt(a.s);
        tx = d.x;
        ty = d.y;
      }
      const tl = Math.hypot(tx, ty) || 1;
      v.lookX = lerp(v.lookX, tx / tl, Math.min(1, dt * 5));
      v.lookY = lerp(v.lookY, ty / tl, Math.min(1, dt * 5));
      v.blinkIn -= dt;
      if (v.blinkIn <= 0) {
        v.blinking = 0.13;
        v.blinkIn = 1.8 + Math.random() * 3.5;
      }
      v.blinking = Math.max(0, v.blinking - dt);
      if (v.scared && Math.random() < dt * 5) {
        this.fx.particles.push({
          x: v.x + (Math.random() - 0.5) * 40,
          y: v.y - 26,
          vx: (Math.random() - 0.5) * 50,
          vy: -70,
          g: 300,
          t: 0,
          life: 0.45,
          size: 4.5,
          rot: 0,
          spin: 0,
          color: "#74c0fc",
          shape: "drop",
        });
      }
      if (a.gold && Math.random() < dt * 9) {
        this.fx.particles.push({
          x: v.x + (Math.random() - 0.5) * 60,
          y: v.y + (Math.random() - 0.5) * 60,
          vx: 0,
          vy: -18,
          g: 0,
          t: 0,
          life: 0.5,
          size: 5 + Math.random() * 4,
          rot: 0,
          spin: 2,
          color: "#fff3a6",
          shape: "spark",
        });
      }
    }
    if (this.avs.size > sim.animals.length) {
      for (const [id, v] of this.avs) if (v.seen !== stamp) this.avs.delete(id);
    }
    this.alarm = lerp(this.alarm, alarm, Math.min(1, dt * 8));

    // Animals on their way out.
    for (const v of this.outs) {
      const o = v.out;
      if (o) o.t += dt;
    }
    for (const v of this.outs) {
      const o = v.out;
      if (o && o.kind === "box" && o.t >= o.dur) {
        const bv = this.bvs[o.slot];
        bv.bounce = 1;
        this.fx.burst(o.x1, o.y1 - 6, 7, SPECIES_COLORS[v.rider], "star", 150, 6, 0.5);
      }
    }
    this.outs = this.outs.filter((v) => v.out !== null && v.out.t < v.out.dur);

    // Boxes.
    for (let i = 0; i < sim.boxes.length; i++) {
      const b = sim.boxes[i];
      const bv = this.bvs[i];
      let hovered = false;
      for (const a of sim.animals) if (a.held && a.hover === i) hovered = true;
      bv.bounce = Math.max(0, bv.bounce - dt * 4.5);
      bv.shake = Math.max(0, bv.shake - dt * 3);
      bv.numPop = Math.max(0, bv.numPop - dt * 5);
      bv.burst = Math.max(0, bv.burst - dt * 3);
      bv.hover = lerp(bv.hover, hovered ? 1 : 0, Math.min(1, dt * 20));
      if (bv.ship) {
        bv.ship.t += dt;
        if (bv.ship.t > 0.6) bv.ship = null;
      }
      // The number changes when the animal lands, not while it is still in the air.
      let landing = false;
      for (const v of this.outs) if (v.out !== null && v.out.kind === "box" && v.out.slot === i) landing = true;
      if (b.swap === 0 && !landing) bv.shown = b.capacity - b.count;
    }
  }

  // ---- Drawing -------------------------------------------------------------

  draw(): void {
    const ctx = this.ctx;
    const sim = this.sim;
    const s = this.scale * this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!this.bg) this.bg = this.paintBackground();
    ctx.drawImage(this.bg, 0, 0);
    if (!sim) return;

    const sx = this.fx.shake > 0 ? (Math.random() - 0.5) * this.fx.shake : 0;
    const sy = this.fx.shake > 0 ? (Math.random() - 0.5) * this.fx.shake : 0;
    ctx.setTransform(s, 0, 0, s, (this.ox + sx * this.scale) * this.dpr, (this.oy + sy * this.scale) * this.dpr);

    this.drawTreads(ctx, sim);

    // Empty seats of held animals.
    for (const a of sim.animals) {
      if (a.held && !a.overdue) {
        const path = sim.paths[a.belt];
        const p = path.pointAt(Math.min(path.length, a.s + this.lead));
        ctx.save();
        ctx.setLineDash([7, 7]);
        ctx.lineDashOffset = -this.time * 30;
        ctx.strokeStyle = "rgba(255,255,255,.75)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    sim.boxes.forEach((_, i) => this.drawBox(ctx, sim, i));

    const riding: AnimalView[] = [];
    const held: AnimalView[] = [];
    for (const v of this.avs.values()) (v.held ? held : riding).push(v);
    riding.sort((a, b) => a.y - b.y || a.id - b.id);
    for (const v of riding) this.drawAnimal(ctx, v);
    for (const v of this.outs) if (v.out && v.out.kind === "exit") this.drawAnimal(ctx, v);

    this.drawHatches(ctx, sim);

    for (const v of this.outs) if (v.out && v.out.kind !== "exit") this.drawAnimal(ctx, v);
    for (const v of held) this.drawAnimal(ctx, v);

    this.drawFx(ctx);
    this.drawOverlays(ctx);
    ctx.setTransform(s, 0, 0, s, this.ox * this.dpr, this.oy * this.dpr);
    this.drawHud(ctx, sim);
  }

  // ---- HUD ---------------------------------------------------------------
  // Drawn on the canvas, not in HTML: while a round is on, nothing else on the
  // page changes, which keeps phone browsers smooth and their taps honest.

  private drawHud(ctx: CanvasRenderingContext2D, sim: GameSim): void {
    const dark = THEMES[this.theme].dark;
    const hud = this.hud;
    const FONT = `Fredoka, "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif`;
    ctx.lineJoin = "round";
    ctx.textBaseline = "middle";

    let x = 10;
    if (!this.demo) {
      // Pause button.
      ctx.fillStyle = "rgba(29,26,43,.8)";
      ctx.beginPath();
      ctx.arc(29, 28, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(29, 25, 17.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      roundRect(ctx, 22.4, 17.5, 4.6, 15, 1.4);
      ctx.fill();
      roundRect(ctx, 31, 17.5, 4.6, 15, 1.4);
      ctx.fill();
      x = 58;
    }

    // Score.
    const scoreText = fmt(Math.max(0, hud.score));
    ctx.font = `700 34px ${FONT}`;
    ctx.textAlign = "left";
    if (dark) {
      ctx.fillStyle = "rgba(0,0,0,.45)";
      ctx.fillText(scoreText, x, 29);
      ctx.fillStyle = "#ffffff";
    } else {
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.strokeText(scoreText, x, 27);
      ctx.fillStyle = INK;
    }
    ctx.fillText(scoreText, x, 27);
    x += Math.max(30, ctx.measureText(scoreText).width) + 9;

    // Streak multiplier with its progress bar.
    const tier = streakMultiplier(sim.streak);
    const tiers = TUNING.streakTiers;
    const lo = tiers[tier - 1];
    const hi = tier < tiers.length ? tiers[tier] : lo;
    const frac = hi > lo ? clamp((sim.streak - lo) / (hi - lo), 0, 1) : 1;
    const multText = `x${sim.mult}`;
    ctx.font = `700 16px ${FONT}`;
    const mw = ctx.measureText(multText).width;
    const pw = 8 + mw + 5 + 34 + 9;
    const pop = hud.multPop > 0 ? 1 + 0.35 * Math.sin(Math.pow(1 - hud.multPop / 0.35, 0.7) * Math.PI) : 1;
    ctx.save();
    ctx.translate(x + pw / 2, 26);
    ctx.scale(pop, pop);
    ctx.fillStyle = [INK, "#2f9e44", "#1c7ed6", "#c2409f", "#e8590c"][Math.min(5, tier) - 1];
    roundRect(ctx, -pw / 2, -13, pw, 26, 13);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(multText, -pw / 2 + 8, 1);
    ctx.fillStyle = "rgba(255,255,255,.25)";
    roundRect(ctx, -pw / 2 + 8 + mw + 5, -3, 34, 6, 3);
    ctx.fill();
    if (frac > 0.02) {
      ctx.fillStyle = "#fcc419";
      roundRect(ctx, -pw / 2 + 8 + mw + 5, -3, Math.max(6, 34 * frac), 6, 3);
      ctx.fill();
    }
    ctx.restore();

    // Round, and any power-up that is running.
    const pills: { text: string; bg: string; fg: string; snow?: boolean }[] = [{ text: sim.round > 0 ? `round ${sim.round}` : "get ready", bg: "rgba(255,255,255,.92)", fg: "#6b2d5c" }];
    if (sim.freeze > 0) pills.push({ text: String(Math.ceil(sim.freeze)), bg: "#1c7ed6", fg: "#ffffff", snow: true });
    if (sim.roar > 0) pills.push({ text: `2x  ${Math.ceil(sim.roar)}`, bg: "#f08c00", fg: "#ffffff" });
    ctx.font = `700 14px ${FONT}`;
    let total = -6;
    const widths: number[] = [];
    for (const pill of pills) {
      const w = 24 + ctx.measureText(pill.text).width + (pill.snow ? 20 : 0);
      widths.push(w);
      total += w + 6;
    }
    let px = STAGE_W / 2 - total / 2;
    for (let i = 0; i < pills.length; i++) {
      const pill = pills[i];
      const w = widths[i];
      ctx.fillStyle = pill.bg;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      roundRect(ctx, px, 11, w, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pill.fg;
      let tx = px + 12;
      if (pill.snow) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let a = 0; a < 3; a++) {
          const ang = (a * Math.PI) / 3 + Math.PI / 2;
          ctx.moveTo(tx + 7 + Math.cos(ang) * 7, 24 + Math.sin(ang) * 7);
          ctx.lineTo(tx + 7 - Math.cos(ang) * 7, 24 - Math.sin(ang) * 7);
        }
        ctx.stroke();
        ctx.lineCap = "butt";
        tx += 20;
      }
      ctx.fillText(pill.text, tx, 25);
      px += w + 6;
    }

    // Hearts, filled from the right.
    const slots = Math.max(TUNING.hearts, sim.hearts);
    for (let i = 0; i < slots; i++) {
      const full = i >= slots - sim.hearts;
      const cx = STAGE_W - 10 - (slots - i) * 35 + 3 + 16;
      let sc = 1;
      let rot = 0;
      if (hud.lostT > 0 && i === slots - sim.hearts - 1) {
        const t = 1 - hud.lostT / 0.5;
        sc = t < 0.6 ? lerp(1.5, 0.8, t / 0.6) : lerp(0.8, 1, (t - 0.6) / 0.4);
        rot = t < 0.6 ? lerp(-0.2, 0.14, t / 0.6) : lerp(0.14, 0, (t - 0.6) / 0.4);
      } else if (hud.gainT > 0 && i === slots - sim.hearts) {
        sc = 1 + 0.35 * Math.sin((1 - hud.gainT / 0.45) * Math.PI);
      }
      this.sprites.draw(ctx, full ? "heart:1" : "heart:0", cx, 24, 32 * sc, rot ? { rot } : undefined);
    }

    // A hint, when there is one.
    const tip = this.tip;
    if (tip) {
      const inK = clamp(tip.t / 0.22, 0, 1);
      const outK = clamp((tip.life - tip.t) / 0.22, 0, 1);
      const show = Math.min(1 - Math.pow(1 - inK, 3), outK);
      ctx.font = `600 15.5px ${FONT}`;
      ctx.textAlign = "center";
      const w = Math.min(560, ctx.measureText(tip.text).width + 44);
      // Along the bottom, where it covers neither the belt nor the boxes.
      const y = lerp(STAGE_H + 40, 379, show);
      ctx.globalAlpha = Math.min(1, show * 1.5);
      ctx.fillStyle = "#37353f";
      ctx.strokeStyle = "#0e0d14";
      ctx.lineWidth = 3;
      roundRect(ctx, STAGE_W / 2 - w / 2, y - 17, w, 34, 17);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tip.text, STAGE_W / 2, y + 1, 520);
      ctx.globalAlpha = 1;
    }
    if (this.meterText) {
      ctx.font = `600 11px ${FONT}`;
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(0,0,0,.55)";
      const w = ctx.measureText(this.meterText).width + 12;
      roundRect(ctx, 6, STAGE_H - 22, w, 17, 5);
      ctx.fill();
      ctx.fillStyle = "#b2f2bb";
      ctx.fillText(this.meterText, 12, STAGE_H - 13);
    }
    ctx.textAlign = "center";
  }

  private trace(ctx: CanvasRenderingContext2D, path: BeltPath, dy = 0): void {
    const pts = path.points;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + dy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y + dy);
  }

  /** The floor, the packing zone and the belts. Painted once, reused every frame. */
  private paintBackground(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const ctx = c.getContext("2d")!;
    const th = THEMES[this.theme];
    const s = this.scale * this.dpr;
    const W = c.width;
    const H = c.height;

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.floorA);
    g.addColorStop(1, th.floorB);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.setTransform(s, 0, 0, s, this.ox * this.dpr, this.oy * this.dpr);
    // The part of the stage plane the screen can see.
    const x0 = -this.ox / this.scale;
    const y0 = -this.oy / this.scale;
    const x1 = x0 + this.cssW / this.scale;
    const y1 = y0 + this.cssH / this.scale;

    // Floor tiles.
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = Math.floor(x0 / 80) * 80; x <= x1; x += 80) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
    for (let y = Math.floor(y0 / 80) * 80 + 20; y <= y1; y += 80) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke();

    // Paw prints wandering across the floor.
    ctx.fillStyle = th.paw;
    const paw = (x: number, y: number, r: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r);
      ctx.beginPath();
      ctx.ellipse(0, 4, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [dx, dy] of [
        [-8, -5],
        [-3, -9],
        [3, -9],
        [8, -5],
      ]) {
        ctx.beginPath();
        ctx.arc(dx, dy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    for (let i = 0; i < 9; i++) paw(40 + i * 92, 372 - (i % 2) * 16 - i * 2, 0.5 + (i % 2) * 0.25);

    const sim = this.sim;
    if (sim) {
      // The packing zone: a painted pad under the boxes.
      const groups = this.zoneRects(sim.depot);
      for (const r of groups) {
        ctx.fillStyle = th.zone;
        roundRect(ctx, r.x, r.y, r.w, r.h, 22);
        ctx.fill();
        ctx.setLineDash([14, 10]);
        ctx.strokeStyle = th.zoneLine;
        ctx.lineWidth = 3.5;
        roundRect(ctx, r.x, r.y, r.w, r.h, 22);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Belts: shadow, steel rails, rubber.
      ctx.lineJoin = "round";
      ctx.lineCap = "butt";
      for (const path of sim.paths) {
        ctx.strokeStyle = "rgba(20,30,50,.2)";
        ctx.lineWidth = 70;
        this.trace(ctx, path, 7);
        ctx.stroke();
      }
      for (const path of sim.paths) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 69;
        this.trace(ctx, path);
        ctx.stroke();
        ctx.strokeStyle = "#ced4da";
        ctx.lineWidth = 64;
        this.trace(ctx, path);
        ctx.stroke();
        ctx.strokeStyle = "#868e96";
        ctx.lineWidth = 57;
        this.trace(ctx, path);
        ctx.stroke();
        ctx.strokeStyle = "#2c3038";
        ctx.lineWidth = 54;
        this.trace(ctx, path);
        ctx.stroke();
      }
    }

    // Leaves creeping in from the corners. It is a jungle, after all.
    const leaves = `leaves:${this.theme}`;
    this.sprites.draw(ctx, leaves, x0 + 62, y1 - 62, 190);
    this.sprites.draw(ctx, leaves, x1 - 62, y1 - 62, 190, { sx: -1, sy: 1 });
    this.sprites.draw(ctx, leaves, x0 + 46, y0 + 46, 150, { sx: 1, sy: -1, alpha: 0.9 });
    this.sprites.draw(ctx, leaves, x1 - 46, y0 + 46, 150, { sx: -1, sy: -1, alpha: 0.9 });

    // Soft vignette to pull the eye to the middle.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.72);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, th.vignette);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    return c;
  }

  /** Boxes that sit close together share one painted pad. */
  private zoneRects(depot: DepotDef): { x: number; y: number; w: number; h: number }[] {
    const boxes = depot.boxes.map((b) => ({ x: b.x - 66, y: b.y - 60, w: 132, h: 118 }));
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const b of boxes) {
      const near = out.find((r) => b.x < r.x + r.w + 20 && b.x + b.w > r.x - 20 && b.y < r.y + r.h + 20 && b.y + b.h > r.y - 20);
      if (near) {
        const x = Math.min(near.x, b.x);
        const y = Math.min(near.y, b.y);
        near.w = Math.max(near.x + near.w, b.x + b.w) - x;
        near.h = Math.max(near.y + near.h, b.y + b.h) - y;
        near.x = x;
        near.y = y;
      } else {
        out.push({ ...b });
      }
    }
    return out;
  }

  private drawTreads(ctx: CanvasRenderingContext2D, sim: GameSim): void {
    const frost = this.frost;
    const gap = 26;
    for (const path of sim.paths) {
      const off = ((this.tread % gap) + gap) % gap;
      ctx.lineCap = "round";
      ctx.strokeStyle = frost > 0.5 ? "#5c7c99" : "#474d57";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      for (let d = off; d < path.length; d += gap) {
        const p = path.pointAt(d);
        const t = path.tangentAt(d);
        ctx.moveTo(p.x - t.y * 21, p.y + t.x * 21);
        ctx.lineTo(p.x + t.y * 21, p.y - t.x * 21);
      }
      ctx.stroke();
      // Arrows showing which way the belt runs.
      const gap2 = gap * 5;
      const off2 = ((this.tread % gap2) + gap2) % gap2;
      ctx.strokeStyle = frost > 0.5 ? "rgba(165,216,255,.5)" : "rgba(252,196,25,.42)";
      ctx.lineWidth = 3.6;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let d = off2 + gap / 2; d < path.length - 6; d += gap2) {
        const p = path.pointAt(d);
        const t = path.tangentAt(d);
        ctx.moveTo(p.x - t.x * 5 - t.y * 9, p.y - t.y * 5 + t.x * 9);
        ctx.lineTo(p.x + t.x * 5, p.y + t.y * 5);
        ctx.lineTo(p.x - t.x * 5 + t.y * 9, p.y - t.y * 5 - t.x * 9);
      }
      ctx.stroke();
    }
  }

  private drawHatches(ctx: CanvasRenderingContext2D, sim: GameSim): void {
    for (const path of sim.paths) {
      const a = path.pointAt(0);
      const ta = path.tangentAt(0);
      const b = path.pointAt(path.length);
      const tb = path.tangentAt(path.length - 1);
      // The arch art opens downwards, so turn it to face along the belt.
      this.sprites.draw(ctx, "hatch:in", a.x - ta.x * 2, a.y - ta.y * 2, 100, { rot: Math.atan2(ta.y, ta.x) - Math.PI / 2 });
      this.sprites.draw(ctx, "hatch:out", b.x + tb.x * 2, b.y + tb.y * 2, 100, { rot: Math.atan2(tb.y, tb.x) + Math.PI / 2 });
      // Lamps: steady green on the way in, red on the way out, flashing when someone is about to escape.
      const lamp = (x: number, y: number, color: string, glow: number) => {
        if (glow > 0.02) {
          ctx.fillStyle = `rgba(255,80,80,${0.35 * glow})`;
          ctx.beginPath();
          ctx.arc(x, y, 20 + glow * 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(x, y, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,.65)";
        ctx.beginPath();
        ctx.arc(x - 2.6, y - 2.8, 2.6, 0, Math.PI * 2);
        ctx.fill();
      };
      lamp(a.x - ta.x * 46, a.y - ta.y * 46, "#40c057", 0);
      const pulse = this.alarm * (0.55 + 0.45 * Math.sin(this.time * 16));
      lamp(b.x + tb.x * 46, b.y + tb.y * 46, pulse > 0.3 ? "#ff6b6b" : "#c92a2a", pulse);
    }
  }

  private drawBox(ctx: CanvasRenderingContext2D, sim: GameSim, i: number): void {
    const b = sim.boxes[i];
    const bv = this.bvs[i];
    const full = b.swap === 0 && b.count >= b.capacity;

    // The shipped box hops, then drops out of the bottom of the screen.
    if (bv.ship) {
      const t = bv.ship.t;
      const hop = t < 0.16 ? Math.sin((t / 0.16) * Math.PI) * 16 : 0;
      const fall = t > 0.16 ? Math.pow((t - 0.16) / 0.44, 2) * 520 : 0;
      const sc = 1 - clamp((t - 0.16) / 0.44, 0, 1) * 0.35;
      this.sprites.draw(ctx, `boxc:${bv.ship.species}`, b.x, b.y - hop + fall, BOX_W * sc, {
        rot: fall * 0.0012,
        alpha: 1 - clamp((t - 0.42) / 0.18, 0, 1),
      });
    }
    if (b.swap > 0) {
      // The new box drops in over the last part of the swap.
      const k = clamp(1 - b.swap / 0.24, 0, 1);
      if (k > 0) {
        const e = 1 - Math.pow(1 - k, 3);
        this.sprites.draw(ctx, `box:${b.species}`, b.x, b.y - (1 - e) * 70, BOX_W, { alpha: k });
      }
      return;
    }

    const squash = Math.sin(bv.bounce * Math.PI) * 0.12;
    const shakeX = bv.shake > 0 ? Math.sin(this.time * 60) * 6 * bv.shake : 0;
    const grow = 1 + bv.hover * 0.07;
    const x = b.x + shakeX;

    if (bv.hover > 0.02 || full) {
      const pulse = full ? 0.6 + 0.4 * Math.sin(this.time * 9) : bv.hover;
      ctx.fillStyle = full ? `rgba(252,196,25,${0.32 * pulse})` : `rgba(255,255,255,${0.5 * bv.hover})`;
      roundRect(ctx, x - 64 * grow, b.y - 58 * grow, 128 * grow, 114 * grow, 26);
      ctx.fill();
    }

    this.sprites.draw(ctx, `box:${b.species}`, x, b.y + squash * 26, BOX_W * grow, {
      sx: 1 + squash,
      sy: 1 - squash,
    });

    // How many more fit. The number counts down as animals go in, like the original.
    const pop = 1 + bv.numPop * 0.35;
    const left = Math.max(0, bv.shown);
    outlined(ctx, String(left), x - 39, b.y - 14, 38 * pop, left === 0 ? "#ffd43b" : "#ffffff", INK, 700, 8);

    if (full) {
      // A nudge to ship it, in the middle of the box's own front: the middle is
      // where a thumb has the most room to miss.
      const bob = Math.sin(this.time * 7) * 2.5;
      const py = b.y + 22 + bob;
      ctx.fillStyle = "#fcc419";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      roundRect(ctx, x - 35, py - 14, 70, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `700 17px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("TAP!", x, py + 0.5);
    }
  }

  private drawAnimal(ctx: CanvasRenderingContext2D, v: AnimalView): void {
    let x = v.x;
    let y = v.y;
    let scale = 1;
    let rot = 0;
    let alpha = 1;
    let flail = v.held;
    const o = v.out;
    if (o) {
      const t = clamp(o.t / o.dur, 0, 1);
      if (o.kind === "box") {
        x = lerp(o.x0, o.x1, t);
        y = lerp(o.y0, o.y1, t) - Math.sin(t * Math.PI) * 26;
        scale = lerp(1.2, 0.42, t);
        rot = t * 0.5;
        flail = false;
      } else if (o.kind === "toss") {
        x = o.x0 + o.vx * o.t;
        y = o.y0 + o.vy * o.t + 0.5 * 1100 * o.t * o.t;
        rot = o.spin * o.t;
        scale = 1.1;
        alpha = 1 - clamp((t - 0.75) / 0.25, 0, 1);
        flail = true;
      } else {
        x = o.x0 + o.dx * t;
        y = o.y0 + o.dy * t;
        alpha = 1 - t * 0.6;
        scale = 1 - t * 0.2;
        flail = false;
      }
    } else {
      const lift = v.lift;
      scale = 1 + lift * 0.22 + Math.sin(v.hop * Math.PI) * 0.12;
      if (v.held) rot = v.swing + Math.sin(this.time * 26 + v.wobble) * 0.1;
      else rot = Math.sin(this.time * 3 + v.wobble) * 0.035;
      if (v.scared) x += Math.sin(this.time * 55 + v.wobble) * 1.6;
      if (this.frost > 0.5 && !v.held) x += Math.sin(this.time * 70 + v.wobble) * 0.9;
      const born = clamp(v.age / 0.25, 0, 1);
      scale *= 0.6 + 0.4 * born;

      // Shadow: tight on the belt, soft and offset when lifted.
      ctx.fillStyle = `rgba(15,20,40,${0.22 - lift * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(x + lift * 5, y + 28 + lift * 16, 27 + lift * 6, 8 + lift * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (v.gold && !o) {
      const g = ctx.createRadialGradient(x, y, 8, x, y, 58);
      g.addColorStop(0, "rgba(255,236,153,.75)");
      g.addColorStop(1, "rgba(255,236,153,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 58, 0, Math.PI * 2);
      ctx.fill();
    }

    const expr = flail ? "flail" : v.blinking > 0 ? "blink" : "idle";
    const squashY = 1 + (v.held && !o ? Math.sin(this.time * 22) * 0.04 : Math.sin(this.time * 4 + v.wobble) * 0.012);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale * squashY);
    if (alpha < 1) ctx.globalAlpha = alpha;
    this.sprites.draw(ctx, `a:${v.rider}:${v.gold ? 1 : 0}:${expr}`, 0, 0, ANIMAL_W);
    if (expr === "idle") {
      const eye = EYES[v.rider];
      const reach = eye.r * 0.42;
      const pr = eye.r * (v.scared ? 0.2 : 0.3);
      ctx.fillStyle = INK;
      for (const side of [-1, 1]) {
        const cx = (side * eye.dx + (side < 0 ? 2.2 : -1.4) + v.lookX * reach) * K;
        const cy = (eye.y - 60 + (side < 0 ? -0.4 : 1.2) + v.lookY * reach + (v.rider === "pig" ? 2.5 : 0)) * K;
        ctx.beginPath();
        ctx.arc(cx, cy, pr * K, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (v.hat) this.sprites.draw(ctx, `hat:${v.hat}`, 0, (HAT_Y[v.rider] - 60 - 15) * K, 57 * K);
    ctx.restore();
    if (alpha < 1) ctx.globalAlpha = 1;

    if (v.overdue && !o) {
      const bob = Math.sin(this.time * 14) * 3;
      outlined(ctx, "!", x + 34, y - 40 + bob, 34, "#ff6b6b", INK, 700, 7);
    }
  }

  private drawFx(ctx: CanvasRenderingContext2D): void {
    for (const p of this.fx.particles) {
      const k = 1 - p.t / p.life;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.fillStyle = p.color;
      drawShape(ctx, p.shape, p.size * (0.5 + 0.5 * k));
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (const p of this.fx.popups) {
      const k = p.t / p.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15) * 0.5);
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      const spot = popupAt(p);
      outlined(ctx, p.text, spot.x, spot.y, p.size * pop, p.color, INK, 700, p.size * 0.26);
    }
    ctx.globalAlpha = 1;
  }

  private drawOverlays(ctx: CanvasRenderingContext2D): void {
    const W = this.canvas.width;
    const H = this.canvas.height;

    // Banner: round announcements, streak words, power-ups.
    const b = this.fx.banner;
    if (b) {
      const k = b.t / b.life;
      const inK = clamp(b.t / 0.16, 0, 1);
      const outK = clamp((b.life - b.t) / 0.22, 0, 1);
      const sc = (0.5 + 0.5 * (1 - Math.pow(1 - inK, 3))) * (0.7 + 0.3 * outK);
      ctx.globalAlpha = Math.min(inK, outK);
      const y = BANNER.y - k * 8;
      outlined(ctx, b.text, BANNER.x, y, BANNER.size * sc, "#ffffff", b.color, 700, 12);
      if (b.sub) outlined(ctx, b.sub, BANNER.x, y + BANNER.subDrop * sc, BANNER.subSize * sc, "#ffffff", INK, 600, 5);
      ctx.globalAlpha = 1;
    }

    // Countdown: big white numerals with a magenta outline, like the 2012 countdown art.
    if (this.count) {
      const t = this.count.t;
      const sc = t < 0.14 ? 0.4 + (t / 0.14) * 0.75 : 1.15 - Math.min(0.15, (t - 0.14) * 0.9);
      ctx.globalAlpha = t > 0.55 ? clamp(1 - (t - 0.55) / 0.2, 0, 1) : 1;
      outlined(ctx, this.count.n === 0 ? "GO!" : String(this.count.n), STAGE_W / 2, STAGE_H / 2 + 10, 150 * sc, "#fff0fa", "#9c2f84", 700, 26 * sc);
      ctx.globalAlpha = 1;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.frost > 0.01) {
      ctx.fillStyle = `rgba(116,192,252,${0.09 * this.frost})`;
      ctx.fillRect(0, 0, W, H);
      this.edge(ctx, "208,235,255", 0.7 * this.frost, 0.46);
    }
    if (this.gold > 0.01) this.edge(ctx, "255,200,40", (0.4 + 0.12 * Math.sin(this.time * 8)) * this.gold, 0.5);
    if (this.fx.flash > 0.01) this.edge(ctx, this.fx.flashColor, 0.75 * this.fx.flash, 0.25);
  }

  /**
   * A glow around the edge of the screen. Painted once, small, and stretched
   * over the screen after that: a full-screen gradient every frame is the most
   * expensive thing a phone can be asked to draw.
   */
  private edge(ctx: CanvasRenderingContext2D, rgb: string, alpha: number, inner: number): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const key = `${rgb}|${inner}|${Math.round((W / H) * 20)}`;
    let glow = this.edges.get(key);
    if (!glow) {
      glow = document.createElement("canvas");
      glow.width = 256;
      glow.height = Math.max(64, Math.round((256 * H) / W));
      const g2 = glow.getContext("2d")!;
      const w = glow.width;
      const h = glow.height;
      const g = g2.createRadialGradient(w / 2, h / 2, Math.min(w, h) * inner, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(1, `rgba(${rgb},1)`);
      g2.fillStyle = g;
      g2.fillRect(0, 0, w, h);
      if (this.edges.size > 8) this.edges.clear();
      this.edges.set(key, glow);
    }
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(glow, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

