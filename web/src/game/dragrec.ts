// A flight recorder for the carry, for tuning it on a real machine.
//
// Open the game with ?rec=1, play, then read window.__jb.rec.summary() in the
// console. It says how evenly the pointer reported while an animal was held,
// and how evenly the animal moved. Nothing is recorded without the switch.

import { Pace } from "../core/glide";

interface Evenness {
  /** Frames counted, all with the hand moving. */
  frames: number;
  /** How much each frame's step differs from its neighbours, as a share of the step. Lower is smoother. */
  rough: number;
  /** Percent of those frames that stood still. */
  stalled: number;
}

export class DragRecorder {
  /** Per frame with an animal in hand: time, where it was drawn, where the pointer really was, reports that frame. */
  private held: [number, number, number, number, number, number][] = [];
  private times: number[] = [];
  private reports = 0;

  /** A pointer report came in. */
  report(): void {
    this.reports++;
  }

  /** A frame of play. `shown` and `real` are given while an animal is in hand. */
  frame(now: number, shown?: { x: number; y: number }, real?: { x: number; y: number }): void {
    this.times.push(now);
    if (this.times.length > 20000) this.times.splice(0, 5000);
    if (shown && real) {
      this.held.push([now, shown.x, shown.y, real.x, real.y, this.reports]);
      if (this.held.length > 20000) this.held.splice(0, 5000);
    }
    this.reports = 0;
  }

  clear(): void {
    this.held = [];
    this.times = [];
  }

  summary(paces: Record<string, Pace>): Record<string, unknown> {
    const gaps: number[] = [];
    for (let i = 1; i < this.times.length; i++) {
      const d = this.times[i] - this.times[i - 1];
      if (d < 200) gaps.push(d);
    }
    gaps.sort((a, b) => a - b);
    const usual = gaps[Math.floor(gaps.length * 0.2)] || 16.7;
    const byRefresh: Record<string, number> = {};
    for (const d of gaps) {
      const k = String(Math.min(5, Math.max(1, Math.round(d / usual))));
      byRefresh[k] = (byRefresh[k] || 0) + 1;
    }

    // Runs of consecutive frames with the same drag going on.
    const animal: number[][] = [];
    const pointer: number[][] = [];
    let a: number[] = [];
    let p: number[] = [];
    let lag = 0;
    let none = 0;
    for (let i = 1; i < this.held.length; i++) {
      const f = this.held[i];
      const g = this.held[i - 1];
      if (f[0] - g[0] > 2.5 * usual) {
        animal.push(a);
        pointer.push(p);
        a = [];
        p = [];
        continue;
      }
      a.push(Math.hypot(f[1] - g[1], f[2] - g[2]));
      p.push(Math.hypot(f[3] - g[3], f[4] - g[4]));
      lag += Math.hypot(f[1] - f[3], f[2] - f[4]);
      if (f[5] === 0) none++;
    }
    animal.push(a);
    pointer.push(p);
    const longest = animal.reduce((best, run, i) => (run.length > animal[best].length ? i : best), 0);
    const show = (run: number[]) => run.slice(8, 48).map((s) => s.toFixed(0)).join(" ");
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const pace: Record<string, unknown> = {};
    for (const [kind, x] of Object.entries(paces)) {
      if (x.gap > 0) pace[kind] = { gapMs: r1(x.gap), clock: x.byStamp ? "stamps" : "frames", ageMs: r1(x.age), unevenByFrame: Math.round(x.unevenByFrame * 100) / 100, unevenByStamp: Math.round(x.unevenByStamp * 100) / 100, lead: x.lead };
    }
    return {
      build: document.documentElement.dataset.build,
      frameMs: r1(usual),
      framesByRefreshes: byRefresh,
      heldFrames: this.held.length,
      framesWithNoReport: none,
      animal: evenness(animal),
      pointer: evenness(pointer),
      meanGapToPointer: this.held.length ? r1(lag / this.held.length) : 0,
      pace,
      animalSteps: show(animal[longest]),
      pointerSteps: show(pointer[longest]),
    };
  }
}

function evenness(runs: number[][]): Evenness {
  let off = 0;
  let total = 0;
  let frames = 0;
  let stalled = 0;
  for (const q of runs) {
    for (let i = 2; i < q.length - 2; i++) {
      const around = (q[i - 2] + q[i - 1] + q[i] + q[i + 1] + q[i + 2]) / 5;
      if (around < 0.7) continue;
      off += Math.abs(q[i] - around);
      total += around;
      frames++;
      if (q[i] < 0.1 * around) stalled++;
    }
  }
  return { frames, rough: Math.round((off / Math.max(1, total)) * 100) / 100, stalled: Math.round((100 * stalled) / Math.max(1, frames)) };
}
