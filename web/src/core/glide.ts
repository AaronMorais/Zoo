// Smooths a pointer that reports in fits and starts.
//
// Screens often redraw faster than a mouse or a finger reports. On a 120 Hz
// MacBook a dragged mouse reports on about every other frame, so an animal that
// simply sat on the pointer moved, stopped, moved, stopped: a stutter in the
// hand while everything else on screen ran smoothly.
//
// A Glide spreads each report's move over the gap it has learned to expect
// before the next report, so the animal moves a little on every frame. When a
// pointer reports on every frame it does nothing at all, and it never runs
// past the pointer: it only ever closes the distance to where the pointer is.

/** How unevenly one kind of pointer (mouse, finger, pen) has been reporting. Shared by every drag of that kind. */
export class Pace {
  /** The longest gap between reports seen lately, in milliseconds. Zero until a drag has taught it something. */
  gap = 0;

  /**
   * @param cap Gaps longer than this are not smoothed over. Smoothing a gap
   *   costs half of it in lag, so this is also the most lag the player can get.
   * @param soften A second, gentle easing on top, as a time constant in
   *   milliseconds. For a mouse, whose pointer is hidden while it carries. Zero for none.
   */
  constructor(
    readonly cap: number,
    readonly soften = 0,
  ) {}
}

/** How fast a learned gap is forgotten when reports come quicker again: a fiftieth of the way per report. */
const FORGET = 0.02;
/** A report this long after the last one is a hand that paused, not a slow pointer. */
const PAUSE = 60;
/** Only a pointer moving at least this far per report teaches the pace. A slow hand skips reports all by itself. */
const BRISK = 2;

export class Glide {
  /** The smoothed position: where the game should treat the pointer as being. */
  x: number;
  y: number;
  private tx: number;
  private ty: number;
  private mx: number;
  private my: number;
  private fresh = false;
  private far = false;
  /** Frame time of the latest report, or -1 before the first frame. */
  private at = -1;

  constructor(
    x: number,
    y: number,
    private readonly pace: Pace,
  ) {
    this.x = this.tx = this.mx = x;
    this.y = this.ty = this.my = y;
  }

  /** The pointer has reported: it really is here now. */
  aim(x: number, y: number): void {
    if (Math.hypot(x - this.tx, y - this.ty) >= BRISK) this.far = true;
    this.tx = x;
    this.ty = y;
    this.fresh = true;
  }

  /** Where the pointer really is. */
  get real(): { x: number; y: number } {
    return { x: this.tx, y: this.ty };
  }

  /** Once a frame. `now` is the frame's time and `dt` the time since the last frame, both in milliseconds. */
  step(now: number, dt: number): void {
    const pace = this.pace;
    if (this.fresh) {
      const since = this.at < 0 ? PAUSE : now - this.at;
      if (since < PAUSE && this.far) {
        const gap = Math.min(pace.cap, since);
        pace.gap = gap > pace.gap ? gap : pace.gap + (gap - pace.gap) * FORGET;
      }
      this.fresh = false;
      this.far = false;
      this.at = now;
    }
    // The latest report's move is spread over the frames until the next report
    // is due. `wait` is how much of that lies beyond this frame.
    const wait = Math.max(0, pace.gap - dt);
    const left = this.at + wait - (now - dt);
    const part = wait < 1 || left <= dt ? 1 : dt / left;
    this.mx += (this.tx - this.mx) * part;
    this.my += (this.ty - this.my) * part;
    if (pace.soften > 0) {
      const k = 1 - Math.exp(-dt / pace.soften);
      this.x += (this.mx - this.x) * k;
      this.y += (this.my - this.y) * k;
    } else {
      this.x = this.mx;
      this.y = this.my;
    }
  }
}
