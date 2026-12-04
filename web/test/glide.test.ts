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

test("a pointer that reports every other frame moves the animal on every frame, with no lag", () => {
  // 120 Hz screen, reports at 60 Hz: 20 units every second frame.
  const reports = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  const out = drag(new Pace(), 1000 / 120, reports);
  const moved = steps(out).slice(12);
  for (const s of moved) assert.ok(Math.abs(s - 10) < 0.01, `every frame moves the same distance, got ${s}`);
  // On a frame with a report the animal is on it, not behind it.
  for (let i = 12; i < out.length; i += 2) assert.equal(out[i], reports[i]);
});

test("the ragged mix recorded from a MacBook trackpad is smoothed out", () => {
  // Reports on some frames, a gap of one frame on others. The hand moves 9 units a frame throughout.
  const pattern = [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
  const reports: (number | null)[] = [];
  for (let i = 0; i < 240; i++) reports.push(pattern[i % pattern.length] ? i * 9 : null);
  const raw = steps(reports.map((r, i) => r ?? (i - 1) * 9));
  assert.ok(raw.filter((s) => s === 0).length > 50, "the raw pointer stands still on a quarter of the frames");
  const moved = steps(drag(new Pace(), 1000 / 120, reports)).slice(40);
  for (const s of moved) assert.ok(Math.abs(s - 9) < 0.5, `every frame moves about 9, got ${s}`);
});

test("it settles on the pointer when the hand stops, after overshooting by a frame at most", () => {
  const reports: (number | null)[] = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  for (let i = 0; i < 30; i++) reports.push(null);
  const out = drag(new Pace(), 1000 / 120, reports);
  assert.ok(Math.abs(out[out.length - 1] - 380) < 0.05, `ends on the last report, got ${out[out.length - 1]}`);
  assert.ok(Math.max(...out) <= 380 + 10 + 1e-6, "never more than one frame of travel past it");
  // Within five frames (about 40 ms) it is back within a unit.
  assert.ok(Math.abs(out[44] - 380) < 1, `settles quickly, got ${out[44]}`);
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

test("with a lead it keeps ahead of the reports, and still settles on the pointer", () => {
  const reports: (number | null)[] = Array.from({ length: 60 }, (_, i) => i * 8);
  for (let i = 0; i < 20; i++) reports.push(null);
  const frame = 1000 / 120;
  const out = drag(new Pace(34, frame / 2), frame, reports);
  for (let i = 20; i < 60; i++) assert.ok(Math.abs(out[i] - (i * 8 + 4)) < 0.05, `half a frame ahead, got ${out[i] - i * 8}`);
  assert.ok(Math.abs(out[out.length - 1] - 59 * 8) < 0.05);
});
