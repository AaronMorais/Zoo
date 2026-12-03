// Geometry for the stage. The stage is 800 x 400 units, origin top left,
// y pointing down (the same as the canvas). Every layout is authored in
// these units and scaled to the screen at draw time.

export interface Vec2 {
  x: number;
  y: number;
}

export const STAGE_W = 800;
export const STAGE_H = 400;

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpV = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function norm(a: Vec2): Vec2 {
  const l = len(a);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 };
}

/**
 * A conveyor belt centre line that can be walked at a constant speed.
 * Built once from a few corner points, then sampled by distance travelled.
 */
export class BeltPath {
  readonly points: Vec2[];
  readonly cum: number[];
  readonly length: number;

  constructor(points: Vec2[]) {
    if (points.length < 2) throw new Error("A belt needs at least two points");
    this.points = points;
    this.cum = [0];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += dist(points[i], points[i - 1]);
      this.cum.push(total);
    }
    this.length = total;
  }

  /** Straight runs joined by round corners of the given radius. */
  static rounded(corners: Vec2[], radius: number, step = 4): BeltPath {
    const out: Vec2[] = [{ ...corners[0] }];
    const lineTo = (target: Vec2) => {
      const from = out[out.length - 1];
      const d = dist(from, target);
      if (d < 1e-6) return;
      const n = Math.max(1, Math.ceil(d / step));
      for (let i = 1; i <= n; i++) out.push(lerpV(from, target, i / n));
    };
    for (let i = 1; i < corners.length - 1; i++) {
      const p = corners[i];
      const dIn = norm(sub(p, corners[i - 1]));
      const dOut = norm(sub(corners[i + 1], p));
      const cross = dIn.x * dOut.y - dIn.y * dOut.x;
      const dot = clamp(dIn.x * dOut.x + dIn.y * dOut.y, -1, 1);
      const turn = Math.acos(dot);
      if (Math.abs(cross) < 1e-6 || turn < 1e-3) {
        lineTo(p);
        continue;
      }
      const maxTangent = Math.min(dist(p, corners[i - 1]), dist(p, corners[i + 1])) * 0.5;
      const tangent = Math.min(radius * Math.tan(turn / 2), maxTangent);
      const r = tangent / Math.tan(turn / 2);
      const a = sub(p, mul(dIn, tangent));
      const side = cross > 0 ? 1 : -1;
      const normal = { x: -dIn.y * side, y: dIn.x * side };
      const centre = add(a, mul(normal, r));
      lineTo(a);
      const start = Math.atan2(a.y - centre.y, a.x - centre.x);
      const n = Math.max(2, Math.ceil((r * turn) / step));
      for (let k = 1; k <= n; k++) {
        const ang = start + (side * turn * k) / n;
        out.push({ x: centre.x + Math.cos(ang) * r, y: centre.y + Math.sin(ang) * r });
      }
    }
    lineTo(corners[corners.length - 1]);
    return new BeltPath(out);
  }

  private segment(s: number): number {
    let lo = 0;
    let hi = this.cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** Position after travelling `s` units from the start. Clamped to the ends. */
  pointAt(s: number): Vec2 {
    if (s <= 0) return { ...this.points[0] };
    if (s >= this.length) return { ...this.points[this.points.length - 1] };
    const i = this.segment(s);
    const span = this.cum[i + 1] - this.cum[i];
    const t = span > 1e-9 ? (s - this.cum[i]) / span : 0;
    return lerpV(this.points[i], this.points[i + 1], t);
  }

  /** Direction of travel at `s`, as a unit vector. */
  tangentAt(s: number): Vec2 {
    const c = clamp(s, 0, this.length - 1e-6);
    const i = Math.min(this.segment(c), this.points.length - 2);
    return norm(sub(this.points[i + 1], this.points[i]));
  }
}
