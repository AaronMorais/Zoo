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
    const out = drag(new Pace(34), frame, reports);
    assert.deepEqual(out, reports);
  }
});

test("a mouse that reports every other frame moves the animal on every frame", () => {
  // 120 Hz screen, reports at 60 Hz: 20 units every second frame.
  const reports = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  const raw = steps(reports.map((r, i) => r ?? (i - 1) * 10));
  assert.ok(raw.filter((s) => s === 0).length > 30, "the raw pointer stalls on half the frames");
  const out = steps(drag(new Pace(34), 1000 / 120, reports)).slice(8);
  for (const s of out) assert.ok(Math.abs(s - 10) < 0.01, `every frame moves the same distance, got ${s}`);
});

test("a ragged mix of reports still moves every frame, and never runs past the pointer", () => {
  // The pattern recorded from a MacBook trackpad: reports on some frames, gaps of one or two on others.
  const pattern = [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1];
  const reports: (number | null)[] = [];
  for (let i = 0; i < 200; i++) reports.push(pattern[i % pattern.length] ? i * 9 : null);
  const out = drag(new Pace(34), 1000 / 120, reports);
  const moved = steps(out).slice(30);
  assert.equal(moved.filter((s) => s < 1).length, 0, "no frame stands still");
  let real = 0;
  for (let i = 0; i < out.length; i++) {
    if (reports[i] !== null) real = reports[i] as number;
    assert.ok(out[i] <= real + 1e-9, "never ahead of where the pointer really is");
  }
});

test("it settles exactly on the pointer when the hand stops", () => {
  const reports: (number | null)[] = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  for (let i = 0; i < 20; i++) reports.push(null);
  for (const pace of [new Pace(34), new Pace(34, 5)]) {
    const out = drag(pace, 1000 / 120, reports);
    assert.ok(Math.abs(out[out.length - 1] - 380) < 0.01, `ends on the last report, got ${out[out.length - 1]}`);
    assert.ok(Math.max(...out) <= 380 + 1e-9, "without overshooting it");
  }
});

test("gaps longer than the cap are not smoothed, so lag stays small", () => {
  // A finger: cap of 20 ms. On a 60 Hz phone a skipped frame is a 33 ms gap, which is left alone.
  const reports = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? i * 10 : null));
  const out = drag(new Pace(20), 1000 / 60, reports);
  // Each report moved the finger 20 units. The animal is most of the way there on the same frame.
  for (let i = 20; i < out.length; i += 2) assert.ok(reports[i] !== null && (reports[i] as number) - out[i] < 4, "stays close to the finger");
});

test("a slow hand does not teach the pace to lag", () => {
  const pace = new Pace(34);
  // Creeping along: a report only every third frame, moving half a unit at a time.
  const slow = Array.from({ length: 90 }, (_, i) => (i % 3 === 0 ? i * 0.15 : null));
  drag(pace, 1000 / 120, slow);
  assert.equal(pace.gap, 0);
  // Then a brisk drag that reports every frame is followed exactly.
  const brisk = Array.from({ length: 30 }, (_, i) => i * 8);
  assert.deepEqual(drag(pace, 1000 / 120, brisk).slice(2), brisk.slice(2));
});
