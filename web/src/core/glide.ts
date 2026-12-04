// Keeps a carried animal moving smoothly when the pointer does not report on every frame.
//
// Measured on a 120 Hz MacBook Pro: the game drew a steady 120 frames a second, but
// while a button was held the trackpad reported on only about half of them. An animal
// that simply sat on the latest report moved, stopped, moved, stopped. It looked like
// the game stuttering, though only the thing in your hand did.
//
// The first fix eased the animal toward each report over a couple of frames. That was
// smooth, but the animal trailed the hand, which felt worse. This version adds no lag.
// On a frame where a report arrives, the animal is on it. On a frame where none does,
// but one is still due, the animal carries on at the speed the pointer was going, which
// is where the pointer almost certainly is. If the report never comes, the pointer has
// stopped, and the animal settles back onto it within a frame or two.
//
// Reports are spaced on one of two clocks, whichever makes the pointer's speed look
// steadier: the frames they arrive on (right for the MacBook, whose time stamps wobble
// by a couple of milliseconds), or their own time stamps (right for a mouse that reports
// at a rate unrelated to the screen's, say 125 Hz on a 144 Hz monitor).
//
// A pointer that reports on every frame is followed exactly, as before.

/** What has been learned about one kind of pointer (mouse, finger, pen). Shared by every drag of that kind. */
export class Pace {
  /** The usual wait between reports while the pointer is moving, in milliseconds. Zero until learned. */
  gap = 0;
  /** How old the freshest report usually is when a frame starts, by its time stamp. */
  age = 12;
  /** True when reports are best spaced by their own time stamps, false for the frames they arrive on. */
  byStamp = false;
  /** How uneven the pointer's speed looks on each clock. Lower is steadier. */
  unevenByFrame = 0;
  unevenByStamp = 0;

  /**
   * @param reach The longest stretch, in milliseconds, to carry on for without a report.
   * @param lead Extra milliseconds to look ahead on every frame. More makes the animal
   *   keep up with the hand better and settle a little less cleanly. Zero is the safe choice.
   */
  constructor(
    public reach = 34,
    public lead = 0,
  ) {}
}

interface Report {
  x: number;
  y: number;
  /** The pointer event's own time stamp, or NaN if it cannot be trusted. */
  stamp: number;
  /** Time of the frame that first saw it. */
  frame: number;
}

/** A longer wait than this between reports is a hand that paused, not a slow pointer. */
const PAUSE = 60;
/** Only a pointer that moved at least this far since its last report teaches the pace. A slow hand skips reports by itself. */
const BRISK = 2;
/** How quickly the usual gap rises to a longer one, and how slowly it falls back. */
const RISE = 0.5;
const FALL = 0.02;
/** A report is overdue once this share of a frame has passed beyond the usual gap. */
const MARGIN = 0.5;
/** Speed on the time stamp clock is measured over at least this long, so that a fast mouse's tiny steps average out. */
const SPAN = 10;
/** How much of the latest change in speed to carry forward. Stops a slowing hand from being overshot. */
const TREND = 0.5;
/** Once a report is overdue, the animal returns to the pointer with this time constant. */
const SETTLE = 6;
const KEEP = 24;

type Clock = "stamp" | "frame";

export class Glide {
  /** Where the game should treat the pointer as being this frame. */
  x: number;
  y: number;
  private readonly seen: Report[] = [];
  private waiting: Report[] = [];
  private tx: number;
  private ty: number;
  /** Frame time of the latest report, or -1 before there is one. */
  private at = -1;
  /** The pointer's speed between the last two reports, on each clock, for judging steadiness. */
  private lastByFrame: [number, number] | null = null;
  private lastByStamp: [number, number] | null = null;
  /** How far ahead of the latest report the animal currently is. */
  private aheadX = 0;
  private aheadY = 0;

  constructor(
    x: number,
    y: number,
    private readonly pace: Pace,
  ) {
    this.x = this.tx = x;
    this.y = this.ty = y;
  }

  /** The pointer has reported: it really is here now. `stamp` is the event's own time stamp, in milliseconds. */
  aim(x: number, y: number, stamp = NaN): void {
    this.tx = x;
    this.ty = y;
    this.waiting.push({ x, y, stamp, frame: 0 });
  }

  /** Where the pointer really is. */
  get real(): { x: number; y: number } {
    return { x: this.tx, y: this.ty };
  }

  /** Once a frame. `now` is the frame's time and `dt` the time since the last frame, both in milliseconds. */
  step(now: number, dt: number): void {
    const pace = this.pace;
    const seen = this.seen;
    if (this.waiting.length > 0) this.take(now);
    const last = seen[seen.length - 1];
    if (!last) return;

    const clock: Clock = pace.byStamp ? "stamp" : "frame";
    // The moment to draw the pointer at. On the frame clock that is simply now. On the
    // stamp clock it is as far back as the freshest report usually is, so that a fresh
    // report is drawn where it is and an older one is carried forward to match.
    const when = (pace.byStamp ? now - pace.age : now) + pace.lead;
    const idle = now - this.at;

    if (when <= last[clock]) {
      // At or before the latest report: on the line between two reports.
      let j = seen.length - 1;
      while (j > 0 && seen[j - 1][clock] > when) j--;
      const b = seen[j];
      const a = j > 0 ? seen[j - 1] : b;
      const span = b[clock] - a[clock];
      const u = span > 0.01 && span < PAUSE ? Math.max(0, (when - a[clock]) / span) : 1;
      this.x = a.x + (b.x - a.x) * u;
      this.y = a.y + (b.y - a.y) * u;
      this.aheadX = this.x - last.x;
      this.aheadY = this.y - last.y;
      return;
    }

    if (idle < pace.gap - MARGIN * dt) {
      // Past the latest report, and the next one is still due: carry on at the pointer's speed.
      const v = this.speed(clock, seen.length - 1);
      if (v) {
        let vx = v[0];
        let vy = v[1];
        // The speed one report earlier. On the frame clock that means the frame before,
        // since reports that arrive together share a frame.
        let earlier = seen.length - 2;
        if (clock === "frame") while (earlier >= 0 && seen[earlier].frame >= last.frame) earlier--;
        const before = this.speed(clock, earlier);
        if (before) {
          vx += TREND * (v[0] - before[0]);
          vy += TREND * (v[1] - before[1]);
          // A hand that is slowing fast may have stopped. Never guess that it turned around.
          if (vx * v[0] + vy * v[1] < 0) vx = vy = 0;
        }
        const ahead = Math.min(when - last[clock], pace.reach);
        this.aheadX = vx * ahead;
        this.aheadY = vy * ahead;
      } else {
        this.aheadX = this.aheadY = 0;
      }
    } else {
      // The report is overdue, so the pointer has stopped. Settle back onto it.
      const keep = Math.exp(-dt / SETTLE);
      this.aheadX *= keep;
      this.aheadY *= keep;
    }
    this.x = last.x + this.aheadX;
    this.y = last.y + this.aheadY;
  }

  /** Takes in the reports that arrived since the last frame, and learns from them. */
  private take(now: number): void {
    const pace = this.pace;
    const seen = this.seen;
    const prev = seen[seen.length - 1];
    const since = this.at < 0 ? PAUSE : now - this.at;
    for (const r of this.waiting) {
      r.frame = now;
      // A stamp is only useful if it is on the same clock as the frames: a little in the past.
      if (!(now - r.stamp > -5 && now - r.stamp < 250)) r.stamp = NaN;
      seen.push(r);
    }
    this.waiting = [];
    while (seen.length > KEEP) seen.shift();
    const last = seen[seen.length - 1];

    if (prev && since < PAUSE) {
      const dx = last.x - prev.x;
      const dy = last.y - prev.y;
      const byFrame: [number, number] = [dx / since, dy / since];
      const between = last.stamp - prev.stamp;
      const byStamp: [number, number] | null = between > 0.5 && between < PAUSE ? [dx / between, dy / between] : null;
      if (Math.hypot(dx, dy) >= BRISK) {
        if (this.lastByFrame) pace.unevenByFrame += (change(byFrame, this.lastByFrame) - pace.unevenByFrame) * 0.08;
        if (byStamp && this.lastByStamp) pace.unevenByStamp += (change(byStamp, this.lastByStamp) - pace.unevenByStamp) * 0.08;
        const gap = Math.min(pace.reach, since);
        pace.gap += (gap - pace.gap) * (gap > pace.gap ? RISE : FALL);
        if (byStamp) {
          const age = now - last.stamp;
          // Tracks the freshest age: quick to follow it down, very slow to drift up.
          pace.age += (age - pace.age) * (age < pace.age ? 0.15 : 0.005);
        }
        // Switch clocks only on clear evidence, so the choice does not flap.
        if (byStamp && pace.unevenByStamp < pace.unevenByFrame * 0.6 - 0.01) pace.byStamp = true;
        else if (!byStamp || pace.unevenByFrame < pace.unevenByStamp * 0.6 - 0.01) pace.byStamp = false;
      }
      this.lastByFrame = byFrame;
      this.lastByStamp = byStamp;
    } else {
      this.lastByFrame = this.lastByStamp = null;
    }
    this.at = now;
  }

  /** The pointer's speed leading up to report `end`, in units per millisecond, or null if it had only just started moving. */
  private speed(clock: Clock, end: number): [number, number] | null {
    const seen = this.seen;
    if (end < 1) return null;
    const b = seen[end];
    const least = clock === "stamp" ? SPAN : 0.5;
    for (let j = end - 1; j >= 0; j--) {
      const span = b[clock] - seen[j][clock];
      if (!(span >= least)) continue; // also skips stamps that are NaN
      if (span > PAUSE) return null;
      return [(b.x - seen[j].x) / span, (b.y - seen[j].y) / span];
    }
    return null;
  }
}

/** How different two speeds are, from 0 (the same) to 1 (opposite or one of them still). */
function change(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) / (Math.hypot(a[0], a[1]) + Math.hypot(b[0], b[1]) + 1e-6);
}
