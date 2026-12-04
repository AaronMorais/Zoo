// A flight recorder for the carry, for tuning it on a real machine.
//
// Open the game with ?rec=1, play, then press the "Copy drag recording" button (or
// read window.__jb.rec.summary() in the console). It says how evenly the pointer
// reported while an animal was held and how evenly the animal moved, replays the
// same drags through other settings of the carry to compare, and includes the drags
// themselves, so that they can be replayed later through code that does not exist yet.
// Nothing is recorded without the switch.

import { Glide, Pace } from "../core/glide";

/**
 * One line of the raw record: what, when (milliseconds), the event's own time stamp, x, y, pointer.
 * What: 0 a drag begins, 1 a frame (with where the animal was drawn), 2 a pointermove,
 * 3 a further report bundled into the same pointermove, 4 a pointerrawupdate.
 */
type Entry = [number, number, number, number, number, number];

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
  private log: Entry[] = [];
  /** Reports since the last frame. They are kept only if an animal turns out to be in that pointer's hand. */
  private fresh: Entry[] = [];
  private carrying = false;

  /** A pointermove came in. */
  report(): void {
    this.reports++;
  }

  /** One position from a pointermove. `first` is false for the further positions bundled into the same event. */
  move(pointer: number, x: number, y: number, stamp: number, first: boolean): void {
    this.fresh.push([first ? 2 : 3, performance.now(), stamp, x, y, pointer]);
  }

  /** One position from a pointerrawupdate, which Chrome sends the moment it has one instead of once a frame. */
  raw(pointer: number, x: number, y: number, stamp: number): void {
    this.fresh.push([4, performance.now(), stamp, x, y, pointer]);
  }

  /** A frame of play. The pointer, `shown` and `real` are given while an animal is in hand. */
  frame(now: number, pointer?: number, shown?: { x: number; y: number }, real?: { x: number; y: number }): void {
    this.times.push(now);
    if (this.times.length > 20000) this.times.splice(0, 5000);
    const carrying = pointer !== undefined && shown !== undefined && real !== undefined;
    if (carrying) {
      this.held.push([now, shown.x, shown.y, real.x, real.y, this.reports]);
      if (this.held.length > 20000) this.held.splice(0, 5000);
      const log = this.log;
      if (!this.carrying) {
        // Where the pointer was when the drag began: before this frame's reports, if it has any.
        const start = this.fresh.find((e) => e[5] === pointer && e[0] !== 4);
        log.push([0, now, 0, start ? start[3] : real.x, start ? start[4] : real.y, pointer]);
      }
      for (const e of this.fresh) if (e[5] === pointer) log.push(e);
      log.push([1, now, 0, shown.x, shown.y, pointer]);
      if (log.length > 60000) log.splice(0, log.findIndex((e, i) => i > 15000 && e[0] === 0));
    }
    this.carrying = carrying;
    this.fresh = [];
    this.reports = 0;
  }

  clear(): void {
    this.held = [];
    this.times = [];
    this.log = [];
  }

  /** Where each recorded drag starts and ends in the log. */
  private drags(): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < this.log.length; i++) {
      if (this.log[i][0] !== 0) continue;
      if (out.length) out[out.length - 1][1] = i;
      out.push([i, this.log.length]);
    }
    return out;
  }

  /**
   * The recorded drags played again through a carry set up by `set`. `stream` is which
   * reports to feed it: 2 for pointermove, 4 for pointerrawupdate. `byArrival` stamps
   * each report with the moment it arrived instead of its own time stamp.
   */
  private replay(set: (p: Pace) => void, stream: 2 | 4 = 2, byArrival = false): string {
    const pace = new Pace();
    set(pace);
    const animal: number[][] = [];
    let gap = 0;
    let frames = 0;
    let back = 0;
    let moving = 0;
    for (const [from, to] of this.drags()) {
      const first = this.log[from];
      const glide = new Glide(first[3], first[4], pace);
      const run: number[] = [];
      let last = first[1];
      let px = first[3];
      let py = first[4];
      // The pointer's own heading, from where it was a few frames ago.
      const trail: [number, number][] = [];
      for (let i = from + 1; i < to; i++) {
        const e = this.log[i];
        if (e[0] !== 1) {
          if (stream === 4 ? e[0] === 4 : e[0] !== 4) glide.aim(e[3], e[4], byArrival ? e[1] : e[2]);
          continue;
        }
        glide.step(e[1], Math.min(50, e[1] - last || 8.3));
        last = e[1];
        const real = glide.real;
        const dx = glide.x - px;
        const dy = glide.y - py;
        run.push(Math.hypot(dx, dy));
        trail.push([real.x, real.y]);
        if (trail.length > 4) {
          const old = trail.shift() as [number, number];
          const hx = real.x - old[0];
          const hy = real.y - old[1];
          const far = Math.hypot(hx, hy);
          if (far > 3) {
            moving++;
            if ((dx * hx + dy * hy) / far < -0.5) back++;
          }
        }
        gap += Math.hypot(glide.x - real.x, glide.y - real.y);
        frames++;
        px = glide.x;
        py = glide.y;
      }
      animal.push(run);
    }
    const e = evenness(animal);
    return `rough ${e.rough} stalled ${e.stalled}% back ${Math.round((1000 * back) / Math.max(1, moving)) / 10}% behind ${Math.round((10 * gap) / Math.max(1, frames)) / 10}`;
  }

  /**
   * The newest drags as text, whole drags only, up to about `budget` characters.
   * d x,y begins a drag (half units). f n is a frame, n tenths of a millisecond after
   * the one before. M, m and r are a pointermove, a further report in the same
   * pointermove, and a pointerrawupdate: tenths of a millisecond after the last frame,
   * how old its time stamp was on arrival (tenths, or x), and how far it moved from the
   * last report of its kind (half units).
   */
  private tape(budget: number): string {
    const half = (n: number) => Math.round(n * 2);
    const tenth = (n: number) => Math.round(n * 10);
    const parts: string[] = [];
    let size = 0;
    const drags = this.drags();
    for (let d = drags.length - 1; d >= 0; d--) {
      const [from, to] = drags[d];
      const first = this.log[from];
      let at = first[1];
      const move = [half(first[3]), half(first[4])];
      const raw = [half(first[3]), half(first[4])];
      let text = `d${move[0]},${move[1]}`;
      for (let i = from + 1; i < to; i++) {
        const e = this.log[i];
        if (e[0] === 1) {
          text += `f${tenth(e[1] - at)}`;
          at = e[1];
          continue;
        }
        const was = e[0] === 4 ? raw : move;
        const x = half(e[3]);
        const y = half(e[4]);
        text += `${e[0] === 4 ? "r" : e[0] === 2 ? "M" : "m"}${tenth(e[1] - at)},${Number.isFinite(e[2]) ? tenth(e[1] - e[2]) : "x"},${x - was[0]},${y - was[1]}`;
        was[0] = x;
        was[1] = y;
      }
      if (size + text.length > budget && parts.length > 0) break;
      parts.unshift(text);
      size += text.length;
      if (size > budget) break;
    }
    return parts.join("");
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

    // Freezes: the game kept drawing with an animal in hand, no report came for a
    // long stretch, and then the pointer turned up far away. The hand never stopped.
    // Nothing in the game can hide these, so they are counted apart from the rest.
    const freezes: { at: number; ms: number; jump: number }[] = [];
    let quiet = -1;
    for (let i = 1; i < this.held.length; i++) {
      const f = this.held[i];
      const g = this.held[i - 1];
      if (f[0] - g[0] > 2.5 * usual) quiet = -1;
      else if (f[5] === 0) {
        if (quiet < 0) quiet = i - 1;
      } else if (quiet >= 0) {
        const from = this.held[quiet];
        const ms = f[0] - from[0];
        const jump = Math.hypot(f[3] - from[3], f[4] - from[4]);
        if (ms >= Math.max(60, 5 * usual) && jump >= 12) freezes.push({ at: from[0], ms, jump });
        quiet = -1;
      }
    }
    const middle = (xs: number[]) => (xs.length ? xs.slice().sort((x, y) => x - y)[xs.length >> 1] : 0);
    const apart = freezes.slice(1).map((z, i) => z.at - freezes[i].at);

    const longest = animal.reduce((best, run, i) => (run.length > animal[best].length ? i : best), 0);
    const show = (run: number[]) => run.slice(8, 48).map((s) => s.toFixed(0)).join(" ");
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const pace: Record<string, unknown> = {};
    for (const [kind, x] of Object.entries(paces)) {
      if (x.gap > 0) pace[kind] = { gapMs: r1(x.gap), framesSkipped: Math.round(x.skip * 100) / 100, waitMs: r1(x.wait), clock: x.byStamp ? "stamps" : "frames", ageMs: r1(x.age), unevenByFrame: Math.round(x.unevenByFrame * 100) / 100, unevenByStamp: Math.round(x.unevenByStamp * 100) / 100 };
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
      events: this.counts(),
      freezes: { count: freezes.length, usualMs: Math.round(middle(freezes.map((z) => z.ms))), usuallyApartMs: Math.round(middle(apart)), biggestJump: Math.round(Math.max(0, ...freezes.map((z) => z.jump))) },
      pace,
      animalSteps: show(animal[longest]),
      pointerSteps: show(pointer[longest]),
      // The same drags again, through other settings.
      replays: {
        "as shipped": this.replay(() => {}),
        "one frame at most": this.replay((p) => (p.most = 1)),
        "two frames at most": this.replay((p) => (p.most = 2)),
        "frame clock": this.replay((p) => (p.clock = "frame")),
        "stamp clock": this.replay((p) => (p.clock = "stamp")),
        "arrival clock": this.replay((p) => (p.clock = "stamp"), 2, true),
        "no wait": this.replay((p) => (p.patience = p.most = 0)),
        "guess, no wait": this.replay((p) => {
          p.patience = p.most = 0;
          p.guess = true;
        }),
        "guess, one frame": this.replay((p) => {
          p.most = 1;
          p.guess = true;
        }),
        "raw updates": this.replay(() => {}, 4),
        "raw updates, arrival clock": this.replay((p) => (p.clock = "stamp"), 4, true),
      },
      tape: this.tape(14000),
    };
  }

  /** How many frames of carrying there were, and how many of them saw each kind of report. */
  private counts(): Record<string, number> {
    const n = { frames: 0, moves: 0, moveParts: 0, framesWithMove: 0, rawUpdates: 0, framesWithRaw: 0 };
    let move = false;
    let raw = false;
    for (const e of this.log) {
      if (e[0] === 2) n.moves++;
      if (e[0] === 2 || e[0] === 3) {
        n.moveParts++;
        move = true;
      } else if (e[0] === 4) {
        n.rawUpdates++;
        raw = true;
      } else if (e[0] === 1) {
        n.frames++;
        if (move) n.framesWithMove++;
        if (raw) n.framesWithRaw++;
        move = raw = false;
      }
    }
    return n;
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
