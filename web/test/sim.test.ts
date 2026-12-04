import { test } from "node:test";
import assert from "node:assert/strict";
import { BeltPath, v2 } from "../src/core/geom";
import { RNG } from "../src/core/rng";
import { DEPOTS, DEPOT_ORDER, TUNING, speedForRound, streakMultiplier } from "../src/core/defs";
import { GameEvent, GameSim } from "../src/core/sim";
import { BOT_SKILLS, Bot, BotSkill, playRun } from "../src/core/bot";

const classic = DEPOTS.classic;

/** Runs the sim until `until` is true or `max` seconds pass, collecting events. */
function runUntil(sim: GameSim, until: () => boolean, max = 120): GameEvent[] {
  const events: GameEvent[] = [];
  let t = 0;
  while (!until() && t < max) {
    sim.step(1 / 60);
    events.push(...sim.drain());
    t += 1 / 60;
  }
  return events;
}

test("belt path: rounded corners keep a constant-speed walk", () => {
  const path = BeltPath.rounded(classic.belts[0].corners, classic.belts[0].radius);
  assert.ok(path.length > 1000 && path.length < 1200, `length ${path.length}`);
  const start = path.pointAt(0);
  const end = path.pointAt(path.length);
  assert.deepEqual([Math.round(start.x), Math.round(start.y)], [34, 312]);
  assert.deepEqual([Math.round(end.x), Math.round(end.y)], [766, 312]);
  // Equal steps in s move the point by (almost) equal distances.
  let prev = path.pointAt(0);
  for (let s = 10; s <= path.length; s += 10) {
    const p = path.pointAt(s);
    const d = Math.hypot(p.x - prev.x, p.y - prev.y);
    assert.ok(d > 9.2 && d < 10.01, `step at s=${s} moved ${d}`);
    prev = p;
  }
  // The top run sits at y = 96.
  const top = path.pointAt(path.length / 2);
  assert.equal(Math.round(top.y), 96);
});

test("rng: same seed gives the same sequence", () => {
  const a = new RNG(42);
  const b = new RNG(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const c = new RNG(43);
  assert.notEqual(new RNG(42).next(), c.next());
});

test("streak multiplier tiers", () => {
  assert.equal(streakMultiplier(0), 1);
  assert.equal(streakMultiplier(5), 1);
  assert.equal(streakMultiplier(6), 2);
  assert.equal(streakMultiplier(14), 3);
  assert.equal(streakMultiplier(26), 4);
  assert.equal(streakMultiplier(42), 5);
  assert.equal(streakMultiplier(500), 5);
});

test("countdown runs 3, 2, 1, GO and then round 1 starts", () => {
  const sim = new GameSim(classic, 1);
  const events = runUntil(sim, () => sim.round === 1, 10);
  const counts = events.filter((e) => e.type === "countdown").map((e) => (e as { n: number }).n);
  assert.deepEqual(counts, [3, 2, 1, 0]);
  assert.ok(sim.time > 2.2 && sim.time < 2.4, `round started at ${sim.time}`);
});

test("boxing an animal in its own box scores and fills the box", () => {
  const sim = new GameSim(classic, 3);
  runUntil(sim, () => sim.animals.length > 0 && sim.animals[0].s > 60);
  const a = sim.animals[0];
  const box = sim.boxes.find((b) => b.species === a.rider)!;
  assert.equal(sim.touchDown(1, { x: a.x, y: a.y }), "grab");
  sim.touchMove(1, { x: box.x, y: box.y + TUNING.liftY });
  assert.equal(a.hover, box.slot);
  sim.touchUp(1, { x: box.x, y: box.y + TUNING.liftY });
  const events = sim.drain();
  assert.ok(events.some((e) => e.type === "boxed"));
  assert.equal(box.count, 1);
  assert.equal(sim.score, 10);
  assert.equal(sim.streak, 1);
  assert.equal(sim.hearts, 3);
});

test("the wrong box costs a heart and resets the streak", () => {
  const sim = new GameSim(classic, 3);
  runUntil(sim, () => sim.animals.length > 0 && sim.animals[0].s > 60);
  const a = sim.animals[0];
  const wrong = sim.boxes.find((b) => b.species !== a.rider)!;
  sim.touchDown(1, { x: a.x, y: a.y });
  sim.touchUp(1, { x: wrong.x, y: wrong.y + TUNING.liftY });
  const events = sim.drain();
  assert.ok(events.some((e) => e.type === "wrongBox"));
  assert.equal(sim.hearts, 2);
  assert.equal(wrong.count, 0);
});

test("letting go away from a box puts the animal back on the belt, and its seat kept moving", () => {
  const sim = new GameSim(classic, 3);
  runUntil(sim, () => sim.animals.length > 0 && sim.animals[0].s > 60);
  const a = sim.animals[0];
  const s0 = a.s;
  sim.touchDown(1, { x: a.x, y: a.y });
  for (let i = 0; i < 60; i++) {
    sim.touchMove(1, { x: 720, y: 220 });
    sim.step(1 / 60);
  }
  assert.ok(a.s > s0 + 60, "the seat moves while the animal is held");
  sim.touchUp(1, { x: 720, y: 220 });
  assert.equal(a.held, false);
  const p = sim.paths[0].pointAt(a.s);
  assert.ok(Math.hypot(a.x - p.x, a.y - p.y) < 1, "back on its seat");
  assert.equal(sim.hearts, 3);
});

test("an animal that rides off the end escapes and costs a heart", () => {
  const sim = new GameSim(classic, 5);
  const events = runUntil(sim, () => sim.hearts < 3, 60);
  assert.ok(events.some((e) => e.type === "escaped"));
  assert.equal(sim.hearts, 2);
});

test("holding an animal past the end makes it overdue: box it or lose it", () => {
  const sim = new GameSim(classic, 5);
  runUntil(sim, () => sim.animals.length > 0 && sim.animals[0].s > 60);
  const a = sim.animals[0];
  sim.touchDown(1, { x: a.x, y: a.y });
  const events = runUntil(sim, () => a.overdue, 40);
  assert.ok(events.some((e) => e.type === "seatLost"));
  assert.equal(sim.hearts >= 2, true);
  const heartsBefore = sim.hearts;
  const box = sim.boxes.find((b) => b.species === a.rider)!;
  sim.touchUp(1, { x: box.x, y: box.y + TUNING.liftY });
  assert.equal(sim.hearts, heartsBefore, "boxing an overdue animal is still a save");
  assert.equal(box.count, 1);
});

test("overfilling a box costs a heart and replaces the box", () => {
  const sim = new GameSim(classic, 9);
  const box = sim.boxes[0];
  runUntil(sim, () => sim.round === 1);
  box.capacity = 1;
  box.count = 1;
  // Wait for an animal of that species (or give up and fake one by retargeting).
  runUntil(sim, () => sim.animals.some((a) => a.s > 60), 30);
  const a = sim.animals.find((x) => x.s > 60)!;
  const target = sim.boxes.find((b) => b.species === a.rider)!;
  target.capacity = 1;
  target.count = 1;
  const serial = target.serial;
  sim.touchDown(1, { x: a.x, y: a.y });
  sim.touchUp(1, { x: target.x, y: target.y + TUNING.liftY });
  const events = sim.drain();
  assert.ok(events.some((e) => e.type === "overfill"));
  assert.equal(sim.hearts, 2);
  assert.equal(target.serial, serial + 1);
  assert.equal(target.count, 0);
  assert.ok(target.swap > 0);
});

test("shipping: a full box is a Perfect Pack, a part-full one pays less", () => {
  const sim = new GameSim(classic, 11);
  runUntil(sim, () => sim.round === 1);
  const box = sim.boxes[0];
  box.capacity = 4;
  box.count = 4;
  assert.equal(sim.touchDown(2, { x: box.x, y: box.y }), "ship");
  let ship = sim.drain().find((e) => e.type === "ship") as Extract<GameEvent, { type: "ship" }>;
  assert.equal(ship.perfect, true);
  assert.equal(ship.points, 100);
  assert.ok(box.swap > 0);
  runUntil(sim, () => box.swap === 0, 2);
  box.capacity = 4;
  box.count = 3;
  sim.touchDown(2, { x: box.x, y: box.y });
  ship = sim.drain().find((e) => e.type === "ship") as Extract<GameEvent, { type: "ship" }>;
  assert.equal(ship.perfect, false);
  assert.equal(ship.points, 15);
  // An empty box cannot be shipped.
  runUntil(sim, () => box.swap === 0, 2);
  assert.equal(sim.touchDown(2, { x: box.x, y: box.y }), "none");
});

test("same seed and same inputs give the same game", () => {
  const scores: number[] = [];
  for (let i = 0; i < 2; i++) {
    const sim = playRun(new GameSim(classic, 2024), BOT_SKILLS.casual, 5, 600);
    scores.push(sim.score * 1000 + sim.round);
  }
  assert.equal(scores[0], scores[1]);
});

test("invariants hold through whole bot games in every depot", () => {
  for (const id of DEPOT_ORDER) {
    for (const seed of [1, 2, 3]) {
      const sim = new GameSim(DEPOTS[id], seed);
      const skill = BOT_SKILLS.good;
      let lastScore = 0;
      const run = playRunChecked(sim, skill, seed, (s) => {
        assert.ok(s.hearts >= 0 && s.hearts <= TUNING.maxHearts, "hearts in range");
        assert.ok(s.score >= lastScore, "score never goes down");
        lastScore = s.score;
        for (const b of s.boxes) assert.ok(b.count >= 0 && b.count <= b.capacity, "box count in range");
        for (const a of s.animals) {
          assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y), "finite positions");
          assert.ok(a.s >= 0 && a.s <= s.paths[a.belt].length + 1e-6, "seat on the belt");
        }
      });
      assert.ok(run.over, `${id} seed ${seed}: a 'good' bot should eventually lose`);
      assert.ok(run.round >= 3, `${id} seed ${seed}: reached round ${run.round}`);
    }
  }
});

function playRunChecked(sim: GameSim, skill: BotSkill, seed: number, check: (s: GameSim) => void): GameSim {
  // Same loop as playRun, with a check every few steps.
  const bot = new Bot(sim, skill, seed);
  const dt = 1 / 60;
  let n = 0;
  while (!sim.over && sim.time < 1800) {
    bot.step(dt);
    sim.step(dt);
    sim.drain();
    if (n++ % 7 === 0) check(sim);
  }
  return sim;
}

test("speed keeps rising and never explodes", () => {
  const c = classic.curve;
  let prev = 0;
  for (let r = 1; r <= 60; r++) {
    const v = speedForRound(c, r);
    assert.ok(v > prev, `round ${r}`);
    assert.ok(v < c.speedMax * 1.6, `round ${r} speed ${v}`);
    prev = v;
  }
});

// Not a pass/fail test: prints how far each kind of player gets, for tuning.
test("balance table", () => {
  const rows: string[] = [];
  for (const id of DEPOT_ORDER) {
    for (const [name, skill] of Object.entries(BOT_SKILLS)) {
      if (name === "show") continue;
      const rounds: number[] = [];
      const scores: number[] = [];
      const times: number[] = [];
      for (let seed = 1; seed <= 24; seed++) {
        const sim = playRun(new GameSim(DEPOTS[id], seed * 7919), skill, seed, 1800);
        rounds.push(sim.round);
        scores.push(sim.score);
        times.push(sim.time);
      }
      const med = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
      const lo = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length * 0.1)];
      const hi = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length * 0.9)];
      rows.push(
        `${id.padEnd(8)} ${name.padEnd(7)} round ${String(lo(rounds)).padStart(2)}/${String(med(rounds)).padStart(2)}/${String(hi(rounds)).padStart(2)}` +
          `  score ${String(lo(scores)).padStart(6)}/${String(med(scores)).padStart(6)}/${String(hi(scores)).padStart(6)}` +
          `  time ${Math.round(med(times))}s`,
      );
    }
  }
  console.log("\nBALANCE (10th / median / 90th percentile over 24 runs)\n" + rows.join("\n") + "\n");
});

test("a tap that lands low on a full box still ships it, not the box below", () => {
  const sim = new GameSim(classic, 11);
  runUntil(sim, () => sim.phase !== "countdown");
  const top = sim.boxes.find((b) => b.y < 250)!;
  const below = sim.boxes.find((b) => b.y > 250 && Math.abs(b.x - top.x) < 10)!;
  top.count = top.capacity;
  below.count = 1;
  const serial = top.serial;
  // 64 units under the top box's middle: past the halfway line to the box below.
  assert.equal(sim.touchDown(1, { x: top.x + 6, y: top.y + 64 }), "ship");
  sim.touchUp(1, { x: top.x + 6, y: top.y + 64 });
  assert.equal(top.serial, serial + 1, "the full box went");
  assert.equal(below.count, 1, "the box below was left alone");
});

test("a tap between two part-filled boxes goes to the nearer one, and empty boxes are not in the way", () => {
  const sim = new GameSim(classic, 12);
  runUntil(sim, () => sim.phase !== "countdown");
  const top = sim.boxes.find((b) => b.y < 250)!;
  const below = sim.boxes.find((b) => b.y > 250 && Math.abs(b.x - top.x) < 10)!;
  top.count = 1;
  below.count = 0;
  const serial = top.serial;
  // Nearer the empty box below, but there is nothing to ship there.
  assert.equal(sim.touchDown(1, { x: top.x, y: top.y + 60 }), "ship");
  assert.equal(top.serial, serial + 1);
});

test("a held animal drops into a box when the finger is on the box, even if the animal floats above it", () => {
  const sim = new GameSim(classic, 3);
  runUntil(sim, () => sim.animals.some((a) => a.rider !== "pig" && a.s > 60));
  const a = sim.animals.find((x) => x.rider !== "pig")!;
  const home = sim.boxes.find((b) => b.species === a.rider)!;
  sim.touchDown(1, { x: a.x, y: a.y });
  // Finger a little above the middle of the box: the animal itself is 36 higher still.
  const finger = { x: home.x, y: home.y - 40 };
  sim.touchMove(1, finger);
  assert.equal(a.hover, home.slot);
  sim.touchUp(1, finger);
  assert.equal(home.count, 1);
  assert.equal(sim.hearts, 3);
});

test("a mouse carries the animal on the pointer, with no lift", () => {
  const sim = new GameSim(classic, 3);
  runUntil(sim, () => sim.animals.some((a) => a.rider !== "pig" && a.s > 60));
  const a = sim.animals.find((x) => x.rider !== "pig")!;
  sim.touchDown(1, { x: a.x, y: a.y }, 0);
  sim.touchMove(1, { x: 300, y: 150 });
  assert.equal(a.x, 300);
  assert.equal(a.y, 150);
  assert.equal(sim.peek({ x: 300, y: 150 }), "none", "a held animal is not offered again");
});
