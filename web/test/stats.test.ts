import test from "node:test";
import assert from "node:assert/strict";
import { Stats } from "../src/game/stats";

const live = { protocol: "https:", hostname: "junglebox.aaronmorais.com" };

function make(): { stats: Stats; sent: any[]; tick: (s: number) => void } {
  const sent: any[] = [];
  let now = 100;
  const stats = new Stats(
    (body) => sent.push(JSON.parse(body)),
    () => now,
  );
  return { stats, sent, tick: (s) => (now += s) };
}

test("notes go out together, with what is known about this opening", () => {
  const { stats, sent, tick } = make();
  stats.start("web", "abc123", new URLSearchParams(""), live);
  stats.set("lang", "en-CA");
  stats.set("in", "touch");
  stats.note("open", { runs: 3, rank: 2 });
  tick(42);
  stats.note("run_end", { depot: "classic", score: 1200 });
  stats.flush();
  assert.equal(sent.length, 1);
  const [batch] = sent;
  assert.equal(batch.p, "web");
  assert.equal(batch.b, "abc123");
  assert.equal(batch.lang, "en-CA");
  assert.equal(batch.in, "touch");
  assert.match(batch.s, /^[a-z0-9]{4,8}$/);
  assert.deepEqual(batch.e, [
    { n: "open", t: 0, d: { runs: 3, rank: 2 } },
    { n: "run_end", t: 42, d: { depot: "classic", score: 1200 } },
  ]);
  stats.flush();
  assert.equal(sent.length, 1, "and nothing is sent twice");
});

test("nothing is sent from a test, a demo or a development copy", () => {
  for (const [query, where] of [
    ["probe=1&seed=21", live],
    ["demo=show&ff=30", live],
    ["attract=1", live],
    ["quiet=1", live],
    ["", { protocol: "http:", hostname: "localhost" }],
    ["", { protocol: "http:", hostname: "127.0.0.1" }],
    ["", { protocol: "file:", hostname: "" }],
  ] as const) {
    const { stats, sent } = make();
    stats.start("web", "abc123", new URLSearchParams(query), where);
    stats.note("open");
    stats.flush();
    assert.equal(sent.length, 0, `${query || where.hostname || where.protocol} stays quiet`);
  }
});

test("the apps count as places people play", () => {
  for (const where of [
    { protocol: "jb:", hostname: "app" },
    { protocol: "https:", hostname: "appassets.androidplatform.net" },
  ]) {
    const { stats, sent } = make();
    stats.start("ios", "1.0", new URLSearchParams(""), where);
    stats.note("open");
    stats.flush();
    assert.equal(sent.length, 1);
  }
});

test("a burst of notes is sent in batches of twenty, and a storm of errors is cut short", () => {
  const { stats, sent } = make();
  stats.start("web", "abc123", new URLSearchParams(""), live);
  for (let i = 0; i < 45; i++) stats.note("screen", { name: `s${i}` });
  assert.equal(sent.length, 2);
  for (let i = 0; i < 50; i++) stats.error(`boom ${i}`, "game.js:1");
  stats.flush();
  const errors = sent.flatMap((b) => b.e).filter((e: any) => e.n === "error");
  assert.equal(errors.length, 5);
});

test("a counter that cannot be reached never breaks the game", () => {
  const stats = new Stats(
    () => {
      throw new Error("offline");
    },
    () => 0,
  );
  stats.start("web", "abc123", new URLSearchParams(""), live);
  stats.note("open");
  assert.doesNotThrow(() => stats.flush());
});
