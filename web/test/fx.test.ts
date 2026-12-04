import test from "node:test";
import assert from "node:assert/strict";
import { BANNER, Fx, Popup, at } from "../src/game/fx";

/** The room each popup takes up right now. */
function boxes(fx: Fx): { text: string; left: number; right: number; top: number; bottom: number }[] {
  return fx.popups.map((p: Popup) => {
    const c = at(p);
    return { text: p.text, left: c.x - p.hw, right: c.x + p.hw, top: c.y - p.hh, bottom: c.y + p.hh };
  });
}

/** Pairs of popups that sit on top of each other, by more than a hair. */
function collisions(fx: Fx): string[] {
  const all = boxes(fx);
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${a.text} on ${b.text}`);
    }
  }
  return out;
}

/** Runs the clock, checking at every frame once things have had a moment to move apart. */
function settleAndWatch(fx: Fx, seconds: number): string[] {
  const seen = new Set<string>();
  for (let t = 0; t < seconds; t += 1 / 60) {
    fx.update(1 / 60);
    if (t > 0.2) for (const c of collisions(fx)) seen.add(c);
  }
  return [...seen];
}

test("points for the last animal and the Perfect Pack that follows do not land on each other", () => {
  for (const [points, size] of [["+50", 20], ["+1,200", 26]] as const) {
    const fx = new Fx();
    const box = { x: 335, y: 312 };
    fx.popup(points, box.x + 58, box.y - 40, "#fff", size);
    for (let i = 0; i < 12; i++) fx.update(1 / 60); // the tap that ships the box comes a fifth of a second later
    fx.popup("PERFECT PACK!", box.x, box.y - 70, "#ffd43b", 24, 1.2);
    fx.popup("+500", box.x, box.y - 44, "#fff", 24, 1.1);
    assert.deepEqual(settleAndWatch(fx, 0.6), []);
    const [, title, score] = boxes(fx);
    assert.ok(title.bottom <= score.top, "the title sits over its points");
  }
});

test("a popup that would land on the banner sits just under it instead, whichever comes first", () => {
  for (const bannerFirst of [true, false]) {
    const fx = new Fx();
    const show = () => fx.show("NICE!", "x2 MULTIPLIER", "#f08c00", 1.1);
    const pop = () => fx.popup("+20", 365, 156, "#fff", 20);
    if (bannerFirst) show(), pop();
    else pop(), show();
    assert.deepEqual(settleAndWatch(fx, 0.5), []);
    const [p] = boxes(fx);
    const underBanner = BANNER.y + BANNER.subDrop + BANNER.subSize * 0.5;
    assert.ok(p.top >= underBanner, `under the banner's second line, got ${p.top} against ${underBanner}`);
    assert.ok(p.top < underBanner + 12, "and right under it, not far away");
    const before = p.top;
    for (let i = 0; i < 20; i++) fx.update(1 / 60);
    assert.ok(Math.abs(boxes(fx)[0].top - before) < 0.5, "where it stays, instead of floating up into the banner");
  }
});

test("popups nowhere near the banner are left alone", () => {
  const fx = new Fx();
  fx.show("ROUND 3", "", "#c2409f", 1.3);
  fx.popup("+20", 110, 226, "#fff", 20);
  const [p] = boxes(fx);
  assert.equal(Math.round((p.top + p.bottom) / 2), 226);
  fx.update(0.5);
  assert.ok(boxes(fx)[0].top < p.top - 10, "and it floats up as usual");
});

test("a Hippo Stomp: the banner, and one number on each box, none of them touching", () => {
  for (const row of [
    [
      { x: 335, y: 200 },
      { x: 465, y: 200 },
      { x: 335, y: 312 },
      { x: 465, y: 312 },
    ],
    [232, 344, 456, 568].map((x) => ({ x, y: 215 })),
    [
      { x: 110, y: 270 },
      { x: 345, y: 196 },
      { x: 455, y: 196 },
      { x: 690, y: 270 },
    ],
  ]) {
    const fx = new Fx();
    fx.popup("+100", row[1].x + 58, row[1].y - 40, "#ffd43b", 26); // the golden hippo that set it off
    fx.show("HIPPO STOMP!", "All boxes shipped", "#f08c00", 1.6);
    for (const b of row) fx.popup("+1,250", b.x, b.y - 4, "#fff", 24, 1.2, false);
    assert.deepEqual(settleAndWatch(fx, 1), []);
    const now = boxes(fx);
    const bannerBottom = BANNER.y + BANNER.subDrop + BANNER.subSize * 0.5;
    for (const [i, b] of row.entries()) {
      // One number for each box, on the box, and clear of the banner.
      const mine = now.filter((p) => p.left < b.x && p.right > b.x && p.top < b.y + 40 && p.bottom > b.y - 40);
      assert.equal(mine.length, 1, `box ${i} shows ${mine.map((p) => p.text).join(" and ") || "nothing"}`);
      const underBanner = mine[0].right > BANNER.x - 150 && mine[0].left < BANNER.x + 150;
      if (underBanner) assert.ok(mine[0].top >= bannerBottom, `${mine[0].text} on box ${i} is under the banner, not on it`);
    }
  }
});

test("a burst of popups in one spot fans out upward instead of piling up", () => {
  const fx = new Fx();
  for (let i = 0; i < 5; i++) {
    fx.popup(`+${(i + 1) * 10}`, 600, 300, "#fff", 20);
    for (let k = 0; k < 4; k++) fx.update(1 / 60);
  }
  assert.deepEqual(settleAndWatch(fx, 0.3), []);
  const tops = boxes(fx).map((b) => b.top);
  for (let i = 1; i < tops.length; i++) assert.ok(tops[i] > tops[i - 1], "the newest is lowest, nearest where it happened");
});
