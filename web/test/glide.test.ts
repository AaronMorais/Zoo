import test from "node:test";
import assert from "node:assert/strict";
import { Glide, Pace } from "../src/core/glide";

/** Runs a drag: `reports[i]` is the pointer's x on frame i, or null when no report came that frame. Returns the smoothed x per frame. */
function drag(pace: Pace, frameMs: number, reports: (number | null)[]): number[] {
  const first = reports.find((r) => r !== null) ?? 0;
  const g = new Glide(first, 0, pace);
  const out: number[] = [];
  let now = 1000;
  for (const r of reports) {
    if (r !== null) g.aim(r, 0);
    g.step(now, frameMs);
    out.push(g.x);
    now += frameMs;
  }
  return out;
}

const steps = (xs: number[]) => xs.slice(1).map((x, i) => x - xs[i]);

test("a pointer that reports every frame is followed exactly", () => {
  for (const frame of [1000 / 60, 1000 / 120]) {
    const reports = Array.from({ length: 60 }, (_, i) => i * 7);
    const out = drag(new Pace(), frame, reports);
    assert.deepEqual(out, reports);
  }
});

test("a pointer that reports every other frame moves the animal on every frame, one frame behind and never more", () => {
  // 120 Hz screen, reports at 60 Hz: 20 units every second frame.
  const reports = Array.from({ length: 120 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  const out = drag(new Pace(), 1000 / 120, reports);
  // It takes a moment to find out that this pointer skips frames. From a tenth of a
  // second in, every step is the same: half way to a report on the frame it arrives,
  // and on it the frame after.
  for (const s of steps(out).slice(14)) assert.ok(Math.abs(s - 10) < 0.01, `every frame moves the same distance, got ${s}`);
  for (let i = 14; i < out.length - 1; i += 2) {
    assert.ok(Math.abs(out[i] - ((reports[i] as number) - 10)) < 0.01);
    assert.ok(Math.abs(out[i + 1] - (reports[i] as number)) < 0.01);
  }
  // Never ahead of where the pointer has actually been.
  for (let i = 0; i < out.length; i++) assert.ok(out[i] <= i * 10 + 0.01, `ahead of the hand on frame ${i}`);
});

test("reports that arrive two to a frame are walked one frame at a time", () => {
  // The same pointer, but the browser hands over both of its last two positions together.
  const g = new Glide(0, 0, new Pace());
  const frame = 1000 / 120;
  const out: number[] = [];
  for (let i = 0; i < 120; i++) {
    if (i % 2 === 0 && i > 0) {
      g.aim((i - 1) * 10, 0);
      g.aim(i * 10, 0);
    }
    g.step(1000 + i * frame, frame);
    out.push(g.x);
  }
  for (const s of steps(out).slice(60)) assert.ok(Math.abs(s - 10) < 0.01, `every frame moves the same distance, got ${s}`);
});

test("set to guess instead of wait, it is on each report as it arrives and carries on in between", () => {
  const reports = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  const pace = new Pace();
  pace.patience = pace.most = 0;
  pace.guess = true;
  const out = drag(pace, 1000 / 120, reports);
  for (const s of steps(out).slice(12)) assert.ok(Math.abs(s - 10) < 0.01, `every frame moves the same distance, got ${s}`);
  for (let i = 12; i < out.length; i += 2) assert.equal(out[i], reports[i]);
});

test("the ragged mix recorded from a MacBook trackpad is smoothed out", () => {
  // Reports on some frames, a gap of one frame on others. The hand moves 9 units a frame throughout.
  const pattern = [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
  const reports: (number | null)[] = [];
  for (let i = 0; i < 240; i++) reports.push(pattern[i % pattern.length] ? i * 9 : null);
  const raw = steps(reports.map((r, i) => r ?? (i - 1) * 9));
  assert.ok(raw.filter((s) => s === 0).length > 50, "the raw pointer stands still on a quarter of the frames");
  const moved = steps(drag(new Pace(), 1000 / 120, reports)).slice(60);
  for (const s of moved) assert.ok(Math.abs(s - 9) < 0.5, `every frame moves about 9, got ${s}`);
});

test("when the hand stops dead the animal stops on the pointer, without running past it", () => {
  const reports: (number | null)[] = Array.from({ length: 100 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  for (let i = 0; i < 30; i++) reports.push(null);
  const out = drag(new Pace(), 1000 / 120, reports);
  assert.ok(Math.abs(out[out.length - 1] - 980) < 0.05, `ends on the last report, got ${out[out.length - 1]}`);
  assert.ok(Math.max(...out) <= 980 + 1e-3, `never past it, peaked ${Math.max(...out) - 980} beyond`);
  assert.ok(Math.abs(out[100] - 980) < 0.05, "and it is there within two frames");
  for (const s of steps(out)) assert.ok(s > -1e-3, "never backwards");
});

test("one late report is waited for, not guessed at", () => {
  // Every other frame as usual, then the report due on frame 80 turns up a frame late.
  const reports: (number | null)[] = [];
  for (let i = 0; i < 140; i++) reports.push(i % 2 === 0 ? i * 10 : null);
  reports[80] = null;
  reports[81] = 810;
  const out = drag(new Pace(), 1000 / 120, reports);
  const moved = steps(out).slice(60, 100);
  assert.equal(moved.filter((s) => s < -0.01).length, 0, "never backwards");
  assert.equal(moved.filter((s) => s < 0.5).length, 1, `it stands still for that one frame: ${moved.map((s) => s.toFixed(0)).join(" ")}`);
  for (let i = 60; i < 140; i++) assert.ok(out[i] <= i * 10 + 0.01, "and is never ahead of the hand");
  // Two frames later it is back in step, between a frame and a frame and a half behind.
  for (let i = 83; i < 140; i++) assert.ok(out[i] >= (i - 1.5) * 10 - 0.01 && out[i] <= (i - 1) * 10 + 0.01, `frame ${i} at ${out[i]}`);
  for (const s of steps(out).slice(83)) assert.ok(Math.abs(s - 10) < 0.5, `and moving evenly again, got ${s}`);
});

/** A report every two or three frames, at random, with the hand moving 10 units a frame. Then the hand stops. */
function ragged(): { reports: (number | null)[]; last: number } {
  const reports: (number | null)[] = [];
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let next = 0;
  for (let i = 0; i < 400; i++) {
    if (i === next) {
      reports.push(i * 10);
      next += rand() < 0.5 ? 2 : 3;
    } else reports.push(null);
  }
  const last = reports.reduce<number>((best, r) => (r === null ? best : r), 0);
  for (let i = 0; i < 30; i++) reports.push(null);
  return { reports, last };
}

test("a pointer that is often two frames late is given a frame and a half, and still never guessed at", () => {
  const { reports, last } = ragged();
  const pace = new Pace();
  const frame = 1000 / 120;
  const out = drag(pace, frame, reports);
  assert.ok(Math.abs(pace.wait - 1.5 * frame) < 0.01, `it waits a frame and a half, got ${pace.wait}`);
  const moved = steps(out).slice(100, 380);
  const raw = steps(reports.map((r, i) => r ?? -1).map((r, i, all) => (r >= 0 ? r : Math.max(...all.slice(0, i))))).slice(100, 380);
  const still = (xs: number[]) => xs.filter((s) => s < 0.5).length;
  assert.ok(still(raw) > moved.length * 0.5, "the pointer itself stands still on most frames");
  assert.ok(still(moved) < moved.length * 0.12, `the animal on few: ${still(moved)} of ${moved.length}`);
  assert.equal(moved.filter((s) => s < -0.01).length, 0, "never backwards");
  for (let i = 0; i < 400; i++) assert.ok(out[i] <= i * 10 + 0.01, "never ahead of the hand");
  assert.ok(Math.abs(out[out.length - 1] - last) < 0.05, "and it ends on the pointer");
  assert.ok(Math.max(...out) <= last + 0.01, "without running past it");
});

test("set to guess, it carries on through late reports and settles if the hand has stopped", () => {
  const { reports, last } = ragged();
  const pace = new Pace();
  pace.guess = true;
  pace.most = 1;
  const out = drag(pace, 1000 / 120, reports);
  const moved = steps(out).slice(100, 380);
  const stalled = moved.filter((s) => s < 0.5).length;
  assert.ok(stalled < moved.length * 0.05, `it rarely stands still: ${stalled} of ${moved.length}`);
  assert.ok(Math.abs(out[out.length - 1] - last) < 0.05, "and it ends on the pointer");
  assert.ok(Math.max(...out) <= last + 10 + 0.01, "having run at most one frame past it");
});

test("a hand that slows to a stop is not overshot", () => {
  // Every other frame reports, while the hand decelerates evenly from 12 units a frame to rest.
  const xs: number[] = [];
  let x = 0;
  for (let i = 0; i < 40; i++) xs.push((x += 12));
  for (let v = 12; v > 0; v -= 0.5) xs.push((x += v));
  for (let i = 0; i < 20; i++) xs.push(x);
  const reports = xs.map((p, i) => (i % 2 === 0 ? p : null));
  const out = drag(new Pace(), 1000 / 120, reports);
  assert.ok(Math.max(...out) <= x + 1.5, `stays within a unit or so of where the hand stopped, peaked ${Math.max(...out) - x} past`);
  for (const s of steps(out).slice(20)) assert.ok(s > -1.5, `never jerks backwards, got ${s}`);
});

test("a mouse on its own clock is spaced by its time stamps", () => {
  // A 100 Hz mouse on a 120 Hz screen: a report every 10 ms, seen on the first frame at least 8 ms later.
  const pace = new Pace();
  const g = new Glide(0, 0, pace);
  const frame = 1000 / 120;
  const speed = 1.5; // units per ms
  let next = 1000;
  const xs: number[] = [];
  let stalls = 0;
  let lastSeen = -1;
  for (let k = 0; k < 400; k++) {
    const now = 1000 + k * frame;
    let got = false;
    while (next + 8 <= now) {
      g.aim((next - 1000) * speed, 0, next);
      next += 10;
      got = true;
    }
    if (!got && lastSeen === k - 1) stalls++;
    if (got) lastSeen = k;
    g.step(now, frame);
    xs.push(g.x);
  }
  assert.ok(stalls > 40, "the screen redraws without a new report about one frame in six");
  assert.equal(pace.byStamp, true, "so the time stamps are the steadier clock");
  for (const s of steps(xs).slice(120)) assert.ok(Math.abs(s - speed * frame) < 0.4, `every frame moves the same distance, got ${s}`);
});

test("time stamps that wobble are not trusted", () => {
  // The MacBook: a report every frame, but stamped alternately 6.1 and 10.6 ms apart.
  const pace = new Pace();
  const g = new Glide(0, 0, pace);
  const frame = 1000 / 120;
  const xs: number[] = [];
  let stamp = 990;
  for (let k = 0; k < 300; k++) {
    const now = 1000 + k * frame;
    stamp += k % 2 ? 6.1 : 10.566;
    g.aim(k * 12, 0, stamp);
    g.step(now, frame);
    xs.push(g.x);
  }
  assert.equal(pace.byStamp, false);
  assert.deepEqual(xs, xs.map((_, k) => k * 12));
});

test("nonsense time stamps are ignored", () => {
  for (const stampOf of [(k: number) => 1.7e12 + k * 8, () => NaN, () => -1, (k: number) => 5000 + k * 8]) {
    const pace = new Pace();
    const g = new Glide(0, 0, pace);
    for (let k = 0; k < 120; k++) {
      g.aim(k * 5, 0, stampOf(k));
      g.step(1000 + k * 8, 8);
      assert.equal(g.x, k * 5);
    }
    assert.equal(pace.byStamp, false);
  }
});

test("a slow hand does not teach the pace to guess", () => {
  const pace = new Pace();
  // Creeping along: a report only every third frame, moving a fraction of a unit at a time.
  const slow = Array.from({ length: 90 }, (_, i) => (i % 3 === 0 ? i * 0.1 : null));
  const out = drag(pace, 1000 / 120, slow);
  assert.equal(pace.gap, 0);
  // With nothing learned, the animal is simply on the latest report.
  for (let i = 0; i < out.length; i++) assert.equal(out[i], Math.floor(i / 3) * 3 * 0.1);
});

test("once it is waiting, a slow stretch that reports on every frame does not end the wait", () => {
  // Fast, a report every other frame. Then two seconds slow, a report every frame. Then fast again.
  const reports: (number | null)[] = [];
  let x = 0;
  for (let i = 0; i < 60; i++) reports.push(i % 2 === 0 ? (x += 20) : null);
  for (let i = 0; i < 240; i++) reports.push((x += 3));
  const fastAgain = reports.length;
  for (let i = 0; i < 60; i++) reports.push(i % 2 === 0 ? (x += 20) : null);
  const pace = new Pace();
  const out = drag(pace, 1000 / 120, reports);
  assert.equal(pace.waits, true);
  // So when the hand speeds up again there is no stutter to get through first.
  for (const s of steps(out).slice(fastAgain + 2)) assert.ok(Math.abs(s - 10) < 0.6, `smooth from the first frame, got ${s}`);
});

test("after a long calm stretch the wait is given up, and the pointer is followed exactly again", () => {
  const reports: (number | null)[] = [];
  let x = 0;
  for (let i = 0; i < 60; i++) reports.push(i % 2 === 0 ? (x += 20) : null);
  for (let i = 0; i < 700; i++) reports.push((x += 3));
  const pace = new Pace();
  const out = drag(pace, 1000 / 120, reports);
  assert.equal(pace.waits, false);
  assert.equal(pace.wait, 0);
  assert.equal(out[out.length - 1], x);
});
