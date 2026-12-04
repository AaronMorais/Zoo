// Turns the SVG art into bitmaps at exactly the size the screen needs, so
// the art is as sharp as vectors but as cheap to draw as images.

import { RIDERS, SPECIES } from "../core/defs";
import { HATS } from "../core/profile";
import { Expression, animalSvg } from "../art/animals";
import { boxClosedSvg, boxOpenSvg, hatSvg, hatchSvg, heartSvg, leavesSvg } from "../art/props";

interface SpriteDef {
  svg: string;
  w: number;
  h: number;
}

export interface DrawOpts {
  rot?: number;
  sx?: number;
  sy?: number;
  alpha?: number;
}

export class SpriteBank {
  private defs = new Map<string, SpriteDef>();
  private bitmaps = new Map<string, HTMLCanvasElement>();
  /** Device pixels per art unit of the bitmaps currently held. */
  px = 0;
  private job = 0;

  constructor() {
    const exprs: Expression[] = ["idle", "blink", "flail"];
    for (const r of RIDERS) {
      for (const e of exprs) {
        this.add(`a:${r}:0:${e}`, animalSvg(r, e, false), 120, 120);
        if (r !== "pig") this.add(`a:${r}:1:${e}`, animalSvg(r, e, true), 120, 120);
      }
    }
    for (const s of SPECIES) {
      this.add(`box:${s}`, boxOpenSvg(s), 120, 120);
      this.add(`boxc:${s}`, boxClosedSvg(s), 120, 120);
    }
    for (const h of HATS) if (h.id !== "none") this.add(`hat:${h.id}`, hatSvg(h.id), 60, 48);
    this.add("hatch:in", hatchSvg("in"), 84, 96);
    this.add("hatch:out", hatchSvg("out"), 84, 96);
    this.add("heart:1", heartSvg(true), 32, 30);
    this.add("heart:0", heartSvg(false), 32, 30);
    this.add("leaves:day", leavesSvg("#37b24d", "#2b8a3e"), 200, 200);
    this.add("leaves:sunset", leavesSvg("#2b8a6e", "#1f6f5c"), 200, 200);
    this.add("leaves:night", leavesSvg("#2f5d8a", "#254a70"), 200, 200);
  }

  add(key: string, svg: string, w: number, h: number): void {
    this.defs.set(key, { svg, w, h });
  }

  /** Renders every sprite at `px` device pixels per art unit. Old bitmaps stay in use until the new set is ready. */
  async render(px: number): Promise<void> {
    const job = ++this.job;
    const next = new Map<string, HTMLCanvasElement>();
    const tasks: Promise<void>[] = [];
    for (const [key, def] of this.defs) {
      tasks.push(
        rasterize(def, px).then((c) => {
          next.set(key, c);
        }),
      );
    }
    await Promise.all(tasks);
    if (job !== this.job) return;
    this.bitmaps = next;
    this.px = px;
  }

  get ready(): boolean {
    return this.bitmaps.size > 0;
  }

  /** Draws a sprite centred on (x, y), `width` wide in the context's current units. */
  draw(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, width: number, o?: DrawOpts): void {
    const bmp = this.bitmaps.get(key);
    const def = this.defs.get(key);
    if (!bmp || !def) return;
    const height = (width * def.h) / def.w;
    const plain = !o || (o.rot === undefined && o.sx === undefined && o.sy === undefined);
    if (o && o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    if (plain) {
      ctx.drawImage(bmp, x - width / 2, y - height / 2, width, height);
    } else {
      ctx.save();
      ctx.translate(x, y);
      if (o!.rot) ctx.rotate(o!.rot);
      ctx.scale(o!.sx ?? 1, o!.sy ?? 1);
      ctx.drawImage(bmp, -width / 2, -height / 2, width, height);
      ctx.restore();
    }
    if (o && o.alpha !== undefined) ctx.globalAlpha = 1;
  }
}

function rasterize(def: SpriteDef, px: number): Promise<HTMLCanvasElement> {
  const w = Math.max(1, Math.ceil(def.w * px));
  const h = Math.max(1, Math.ceil(def.h * px));
  // Give the SVG the target pixel size so the browser rasterizes the vectors at full sharpness.
  const svg = def.svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${w}" height="${h}"`);
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas);
    };
    img.onerror = () => resolve(canvas);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
