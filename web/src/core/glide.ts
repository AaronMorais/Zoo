// Keeps a carried animal moving smoothly when the pointer does not report on every frame.
//
// Measured on a 120 Hz MacBook Pro: the game drew a steady 120 frames a second, but
// while a button was held the trackpad reported on only about half of them. An animal
// that simply sat on the latest report moved, stopped, moved, stopped. It looked like
// the game stuttering, though only the thing in your hand did.
//
// Two earlier fixes were tried on that machine and both were wrong. Easing toward each
// report over a few frames was smooth but trailed the hand. Carrying on at the
// pointer's speed through the empty frames kept up, but twitched backwards whenever
// the hand stopped or turned, because every guess was a guess.
//
// So nothing is guessed. Once a pointer is seen to skip frames, the animal is drawn
// where the pointer was one frame ago. On that schedule the next report is normally
// already in, a report that covers two frames is walked in two equal steps, and the
// animal can never be ahead of the hand. If the pointer often goes two frames without
// a report, as that trackpad does, the wait stretches to a frame and a half and no
// further. A pointer that reports on every frame pays nothing: it is followed exactly.
//
// A report that is later even than that leaves the animal waiting on the last one.
//
// Reports are spaced on one of two clocks, whichever makes the pointer's speed look
// steadier: the frames they arrive on (right for the MacBook, whose time stamps wobble
// by a couple of milliseconds), or their own time stamps (right for a mouse that reports
// at a rate unrelated to the screen's, say 125 Hz on a 144 Hz monitor).

/** What has been learned about one kind of pointer (mouse, finger, pen). Shared by every drag of that kind. */
export class Pace {
  /** The usual wait between reports while the pointer is moving, in milliseconds. Zero until learned. */
  gap = 0;
  /** The share of frames, while the pointer is moving, that pass with no report. */
  skip = 0;
  /** True once the pointer skips frames often enough to be worth drawing a frame behind. */
  waits = false;
  /** Milliseconds of movement since it last skipped a frame. Enough of it, and the waiting ends. */
  calm = 0;
  /** How far back the animal is being drawn right now, in milliseconds. */
  wait = 0;
  /** How old the freshest report usually is when a frame starts, by its time stamp. */
  age = 12;
  /** True when reports are best spaced by their own time stamps, false for the frames they arrive on. */
  byStamp = false;
  /** How uneven the pointer's speed looks on each clock. Lower is steadier. */
  unevenByFrame = 0;
  unevenByStamp = 0;

  // The rest are settings. The drag recorder (game/dragrec.ts) replays a real drag
  // through several combinations of them, to compare on the machine in question.

  /** Frames to wait once the pointer is known to skip frames: at least this many... */
  patience = 1;
  /** ...and at most this many, when its reports are often further apart than two frames. */
  most = 1.5;
  /**
   * Carry on at the pointer's speed through a frame whose report is still due, instead
   * of holding still. Closer to the hand, but it twitches back when the hand has stopped.
   */
  guess = false;
  /** When guessing, how much of the latest change in speed to carry forward. */
  trend = 0;
  /** Which clock to space reports on. "auto" picks whichever makes the pointer's speed look steadier. */
  clock: "auto" | "frame" | "stamp" = "auto";

  /** @param reach The longest gap between reports, in milliseconds, that still counts as the pointer moving steadily. */
  constructor(public reach = 34) {}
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
/** Once a report is overdue, the animal returns to the pointer with this time constant. */
const SETTLE = 6;
/** How much one frame counts toward the share of frames skipped. */
const HEED = 0.05;
/** Start drawing a frame behind once this share of frames is skipped, and stop once it has stayed under the lower one... */
const WAIT_ABOVE = 0.12;
const WAIT_BELOW = 0.04;
/** ...for this many milliseconds of movement. */
const CALM = 4000;
/** Time stamps are only worth using if they make the pointer's speed look this steady. */
const TRUSTY = 0.2;
/** The wait changes by at most this share of a frame per frame, so turning it on or off is never seen. */
const SLEW = 0.04;
const QUICK = 0.2;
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
    if (this.waiting.length > 0) this.take(now, dt);
    const last = seen[seen.length - 1];
    if (!last) return;

    const clock: Clock = pace.byStamp ? "stamp" : "frame";
    // How far back to draw. It eases toward its target, so a change is never a jump.
    const frames = Math.max(pace.patience, Math.min(pace.most, pace.gap / dt - 1));
    const want = pace.waits ? dt * frames : 0;
    // The first frame of waiting comes in quickly: until it has, the animal is still stuttering.
    const slew = dt * (pace.wait < dt * pace.patience && want > pace.wait ? QUICK : SLEW);
    pace.wait += Math.max(-slew, Math.min(slew, want - pace.wait));
    // The moment to draw the pointer at. The present is now on the frame clock, and as
    // far back as the freshest report usually is on the stamp clock.
    const when = (pace.byStamp ? now - pace.age : now) - pace.wait;
    const idle = now - this.at;

    if (when <= last[clock] + 1e-6) {
      // At or before the latest report: on the line between two reports. On the frame
      // clock, reports that arrived together count as one, the last of them.
      let j = seen.length - 1;
      let a = last;
      for (;;) {
        let first = j;
        if (clock === "frame") while (first > 0 && seen[first - 1].frame === seen[j].frame) first--;
        if (first === 0) {
          a = seen[j];
          break;
        }
        a = seen[first - 1];
        if (!(a[clock] > when)) break;
        j = first - 1;
      }
      const b = seen[j];
      const span = b[clock] - a[clock];
      const u = span > 0.01 && span < PAUSE ? Math.max(0, (when - a[clock]) / span) : 1;
      this.x = a.x + (b.x - a.x) * Math.min(1, u);
      this.y = a.y + (b.y - a.y) * Math.min(1, u);
      this.aheadX = this.aheadY = 0;
      return;
    }

    if (pace.guess && idle < pace.gap - MARGIN * dt) {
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
          vx += pace.trend * (v[0] - before[0]);
          vy += pace.trend * (v[1] - before[1]);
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
      // Nothing newer to go on. Rest on the latest report, easing back if a guess ran past it.
      const keep = Math.exp(-dt / SETTLE);
      this.aheadX *= keep;
      this.aheadY *= keep;
    }
    this.x = last.x + this.aheadX;
    this.y = last.y + this.aheadY;
  }

  /** Takes in the reports that arrived since the last frame, and learns from them. */
  private take(now: number, dt: number): void {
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
        // Every frame since the last report but this one went by empty.
        for (let empty = Math.round(since / dt) - 1; empty > 0; empty--) pace.skip += (1 - pace.skip) * HEED;
        pace.skip -= pace.skip * HEED;
        if (pace.skip > WAIT_ABOVE) pace.waits = true;
        // Giving the wait up is slow on purpose. The MacBook's trackpad reports on every
        // frame while it moves slowly and on every other frame once it speeds up, and
        // the animal should not stutter again each time it does. Waiting while slow costs
        // nothing that can be seen.
        pace.calm = pace.skip < WAIT_BELOW ? pace.calm + since : 0;
        if (pace.calm > CALM) pace.waits = false;
        if (byStamp) {
          const age = now - last.stamp;
          // Tracks the freshest age: quick to follow it down, very slow to drift up.
          pace.age += (age - pace.age) * (age < pace.age ? 0.15 : 0.005);
        }
        // Switch clocks only on clear evidence, so the choice does not flap.
        if (pace.clock !== "auto") pace.byStamp = pace.clock === "stamp" && byStamp !== null;
        else if (byStamp && pace.unevenByStamp < TRUSTY && pace.unevenByStamp < pace.unevenByFrame * 0.6 - 0.01) pace.byStamp = true;
        else if (!byStamp || pace.unevenByStamp > TRUSTY * 1.25 || pace.unevenByFrame < pace.unevenByStamp * 0.6 - 0.01) pace.byStamp = false;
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
