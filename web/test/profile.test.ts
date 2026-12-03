import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPOTS } from "../src/core/defs";
import { GameSim, emptyStats } from "../src/core/sim";
import { BOT_SKILLS, playRun } from "../src/core/bot";
import {
  HATS,
  MAX_RANK,
  applyRun,
  loadProfile,
  makeMission,
  missionText,
  newProfile,
  nextUnlock,
  rankForXp,
  unlocksAtRank,
  xpToNext,
} from "../src/core/profile";

test("ranks: xp thresholds add up and stop at the top", () => {
  assert.equal(rankForXp(0).rank, 1);
  assert.equal(rankForXp(199).rank, 1);
  assert.equal(rankForXp(200).rank, 2);
  let total = 0;
  for (let r = 1; r < MAX_RANK; r++) total += xpToNext(r);
  assert.equal(rankForXp(total).rank, MAX_RANK);
  assert.equal(rankForXp(total * 10).rank, MAX_RANK);
  assert.equal(rankForXp(total * 10).need, 0);
});

test("every rank from 2 up unlocks something, and every hat has a rank", () => {
  for (let r = 2; r <= MAX_RANK; r++) assert.ok(unlocksAtRank(r).length >= 1, `rank ${r} unlocks nothing`);
  for (const h of HATS) assert.ok(h.rank >= 1 && h.rank <= MAX_RANK);
  assert.equal(nextUnlock(MAX_RANK), null);
  assert.equal(nextUnlock(1)!.rank, 2);
});

test("missions: readable text, growing targets, no duplicate kinds in a set", () => {
  const seen = new Set<string>();
  for (let seq = 0; seq < 60; seq++) {
    const m = makeMission(seq, []);
    assert.ok(m.target > 0 && m.xp >= 100);
    const text = missionText(m);
    assert.ok(text.length > 5 && !text.includes("undefined"), text);
    seen.add(m.kind);
  }
  assert.ok(seen.size >= 9, `only ${seen.size} kinds of mission came up`);
  const a = makeMission(10, []);
  const b = makeMission(11, [a.kind]);
  assert.notEqual(a.kind, b.kind);
});

test("applyRun: bests, totals, missions and rank ups", () => {
  const p = newProfile();
  const sim = playRun(new GameSim(DEPOTS.classic, 99), BOT_SKILLS.casual, 3, 900);
  const summary = applyRun(p, "classic", sim.stats);
  assert.equal(summary.newBest, true);
  assert.equal(p.best.classic, sim.score);
  assert.equal(p.totals.runs, 1);
  assert.equal(p.missions.length, 3);
  assert.ok(summary.missions.some((m) => m.completed), "a casual bot run finishes at least one starter mission");
  assert.ok(p.xp > 0);
  assert.ok(summary.rankAfter.rank >= summary.rankBefore.rank);
  if (summary.rankAfter.rank > summary.rankBefore.rank) assert.ok(summary.unlocks.length > 0);
  // A worse run does not replace the best.
  const s2 = emptyStats();
  s2.score = 10;
  s2.round = 1;
  const again = applyRun(p, "classic", s2);
  assert.equal(again.newBest, false);
  assert.equal(p.best.classic, sim.score);
});

test("save data: round trip, and junk falls back to a fresh profile", () => {
  const p = newProfile();
  p.xp = 5000;
  p.hat = "party";
  p.best.classic = 1234;
  const back = loadProfile(JSON.stringify(p));
  assert.equal(back.xp, 5000);
  assert.equal(back.hat, "party");
  assert.equal(back.best.classic, 1234);
  assert.equal(loadProfile("not json").xp, 0);
  assert.equal(loadProfile(null).missions.length, 3);
  assert.equal(loadProfile('{"v":1,"xp":-5}').xp, 0);
  // A hat or depot the rank does not allow is reset.
  const cheat = newProfile();
  cheat.hat = "crown";
  cheat.depot = "bend";
  const fixed = loadProfile(JSON.stringify(cheat));
  assert.equal(fixed.hat, "none");
  assert.equal(fixed.depot, "classic");
});

test("long haul: hundreds of runs never break the profile", () => {
  const p = newProfile();
  for (let i = 0; i < 150; i++) {
    const sim = playRun(new GameSim(DEPOTS.classic, i + 1), BOT_SKILLS.novice, i, 600);
    applyRun(p, "classic", sim.stats);
    assert.equal(p.missions.length, 3);
    const kinds = new Set(p.missions.map((m) => m.kind));
    assert.equal(kinds.size, 3, "three different kinds of mission");
  }
  assert.equal(rankForXp(p.xp).rank, MAX_RANK);
  assert.ok(p.missionsDone > 30, `missions done: ${p.missionsDone}`);
});
