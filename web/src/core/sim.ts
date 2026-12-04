// The whole game with no graphics in it. Feed it touches and time, read back
// the state and a list of events. Deterministic for a given seed and input.

import { BeltPath, STAGE_H, STAGE_W, Vec2, clamp } from "./geom";
import { RNG } from "./rng";
import {
  DepotDef,
  GOLD_POWER,
  PowerUp,
  Rider,
  SPECIES,
  Species,
  TUNING,
  capacityWeights,
  countForRound,
  gapScaleForRound,
  pigChanceForRound,
  speciesCountForRound,
  speedForRound,
  streakMultiplier,
} from "./defs";

export interface Animal {
  id: number;
  rider: Rider;
  gold: boolean;
  belt: number;
  /** Distance of the animal's seat along its belt. The seat keeps moving while the animal is held. */
  s: number;
  x: number;
  y: number;
  held: boolean;
  /** Id of the touch holding it, or -1. */
  touch: number;
  /** True once the seat has run off the end while the animal is in hand. It must be boxed now. */
  overdue: boolean;
  /** Slot of the box under a held animal, or -1. */
  hover: number;
  /** How far above the finger it is carried. */
  lift: number;
  gone: boolean;
}

export interface Box {
  slot: number;
  x: number;
  y: number;
  species: Species;
  capacity: number;
  count: number;
  /** Seconds until the replacement box arrives. 0 when the box is ready. */
  swap: number;
  /** Goes up every time the box is replaced. */
  serial: number;
}

export type LossReason = "escaped" | "wrongBox" | "overfill" | "pigBoxed";
export type Phase = "countdown" | "spawning" | "clearing" | "intermission" | "over";

export type GameEvent =
  | { type: "countdown"; n: number }
  | { type: "roundStart"; round: number }
  | { type: "roundClear"; round: number; bonus: number; flawless: boolean }
  | { type: "spawn"; id: number }
  | { type: "grab"; id: number }
  | { type: "release"; id: number }
  | { type: "seatLost"; id: number }
  | { type: "boxed"; id: number; slot: number; points: number; gold: boolean; full: boolean }
  | { type: "wrongBox"; id: number; slot: number }
  | { type: "overfill"; id: number; slot: number }
  | { type: "pigBoxed"; id: number; slot: number }
  | { type: "escaped"; id: number; forgiven: boolean }
  | { type: "pigPassed"; id: number; points: number }
  | { type: "goldMissed"; id: number }
  | {
      type: "ship";
      slot: number;
      count: number;
      capacity: number;
      perfect: boolean;
      points: number;
      species: Species;
      auto: boolean;
    }
  | { type: "boxArrive"; slot: number }
  | { type: "emptyTap"; slot: number }
  | { type: "heartLost"; reason: LossReason; hearts: number }
  | { type: "heartGained"; hearts: number }
  | { type: "streak"; streak: number; mult: number; up: boolean }
  | { type: "streakLost"; was: number }
  | { type: "powerStart"; power: PowerUp; time: number }
  | { type: "powerEnd"; power: PowerUp }
  | { type: "bonus"; points: number; label: string }
  | { type: "gameOver"; score: number; round: number };

/** What happened in one run. Missions and the results screen read this. */
export interface RunStats {
  score: number;
  round: number;
  time: number;
  boxed: Record<Species, number>;
  perfects: number;
  shipped: number;
  pigsPassed: number;
  goldBoxed: number;
  bestStreak: number;
  heartsLost: number;
  roundsCleared: number;
  flawlessRounds: number;
  /** Rounds cleared before the first heart was lost. */
  cleanRounds: number;
  powers: Record<PowerUp, number>;
  escaped: number;
  wrong: number;
  overfills: number;
  pigsBoxed: number;
}

export function emptyStats(): RunStats {
  return {
    score: 0,
    round: 0,
    time: 0,
    boxed: { penguin: 0, elephant: 0, hippo: 0, lion: 0 },
    perfects: 0,
    shipped: 0,
    pigsPassed: 0,
    goldBoxed: 0,
    bestStreak: 0,
    heartsLost: 0,
    roundsCleared: 0,
    flawlessRounds: 0,
    cleanRounds: 0,
    powers: { freeze: 0, heart: 0, fresh: 0, roar: 0 },
    escaped: 0,
    wrong: 0,
    overfills: 0,
    pigsBoxed: 0,
  };
}

export class GameSim {
  readonly depot: DepotDef;
  readonly paths: BeltPath[];
  readonly stats: RunStats = emptyStats();

  animals: Animal[] = [];
  boxes: Box[];
  hearts: number = TUNING.hearts;
  score = 0;
  streak = 0;
  round = 0;
  phase: Phase = "countdown";
  time = 0;
  /** Seconds left on the timed powers. */
  freeze = 0;
  roar = 0;

  private rng: RNG;
  private events: GameEvent[] = [];
  private nextId = 1;
  private phaseTimer = 0;
  private countTicks = 0;
  private toSpawn = 0;
  private spawnTimer = 0;
  private roundFlawless = true;
  private mercy = 0;
  private lastRider: Rider | null = null;
  private sameRun = 0;
  private sinceGold = 99;

  constructor(depot: DepotDef, seed: number) {
    this.depot = depot;
    this.rng = new RNG(seed);
    this.paths = depot.belts.map((b) => (b.radius > 0 ? BeltPath.rounded(b.corners, b.radius) : new BeltPath(b.corners)));
    this.boxes = depot.boxes.map((b, slot) => ({
      slot,
      x: b.x,
      y: b.y,
      species: b.species,
      capacity: 5,
      count: 0,
      swap: 0,
      serial: 0,
    }));
    this.phaseTimer = TUNING.countdownStep * 4;
  }

  // ---- Reading the state -------------------------------------------------

  /** Score multiplier right now: the streak tier, doubled while Roar is on. */
  get mult(): number {
    return streakMultiplier(this.streak) * (this.roar > 0 ? 2 : 1);
  }

  /** Belt speed right now, in units per second. 0 while frozen. */
  get speed(): number {
    if (this.freeze > 0) return 0;
    return speedForRound(this.depot.curve, Math.max(1, this.round));
  }

  get over(): boolean {
    return this.phase === "over";
  }

  /** Species that ride the belt in the current round. */
  activeSpecies(): Species[] {
    const n = speciesCountForRound(this.depot.curve, Math.max(1, this.round));
    return SPECIES.slice(0, n);
  }

  /** Takes the events that have piled up since the last call. */
  drain(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---- Time --------------------------------------------------------------

  step(dt: number): void {
    if (this.phase === "over") return;
    this.time += dt;
    this.stats.time = this.time;
    if (this.mercy > 0) this.mercy -= dt;

    if (this.roar > 0) {
      this.roar -= dt;
      if (this.roar <= 0) {
        this.roar = 0;
        this.emit({ type: "powerEnd", power: "roar" });
      }
    }
    const frozen = this.freeze > 0;
    if (frozen) {
      this.freeze -= dt;
      if (this.freeze <= 0) {
        this.freeze = 0;
        this.emit({ type: "powerEnd", power: "freeze" });
      }
    }

    for (const b of this.boxes) {
      if (b.swap > 0) {
        b.swap -= dt;
        if (b.swap <= 0) {
          b.swap = 0;
          this.emit({ type: "boxArrive", slot: b.slot });
        }
      }
    }

    switch (this.phase) {
      case "countdown": {
        this.phaseTimer -= dt;
        const elapsed = TUNING.countdownStep * 4 - this.phaseTimer;
        while (this.countTicks < 4 && elapsed >= this.countTicks * TUNING.countdownStep) {
          this.emit({ type: "countdown", n: 3 - this.countTicks });
          this.countTicks++;
        }
        if (this.countTicks >= 4) this.startRound(1);
        break;
      }
      case "spawning": {
        if (!frozen) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            if (this.trySpawn()) {
              this.toSpawn--;
              this.spawnTimer = Math.max(0.05, this.spawnTimer + this.nextGap());
            } else {
              this.spawnTimer = 0.08;
            }
            if (this.toSpawn <= 0) this.phase = "clearing";
          }
        }
        break;
      }
      case "clearing": {
        if (this.animals.length === 0) {
          const flawless = this.roundFlawless;
          const bonus = TUNING.pointsRound * this.round * (flawless ? 2 : 1);
          this.score += bonus;
          this.stats.roundsCleared++;
          if (flawless) this.stats.flawlessRounds++;
          if (this.stats.heartsLost === 0) this.stats.cleanRounds = this.round;
          this.emit({ type: "roundClear", round: this.round, bonus, flawless });
          this.phase = "intermission";
          this.phaseTimer = TUNING.intermission;
        }
        break;
      }
      case "intermission": {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) this.startRound(this.round + 1);
        break;
      }
    }

    if (!frozen) {
      const v = this.speed;
      for (const a of this.animals) {
        if (a.gone) continue;
        const path = this.paths[a.belt];
        if (!a.overdue) a.s += v * dt;
        if (a.held) {
          if (!a.overdue && a.s >= path.length) {
            a.s = path.length;
            a.overdue = true;
            this.emit({ type: "seatLost", id: a.id });
          }
        } else if (a.s >= path.length) {
          this.escape(a);
        } else {
          const p = path.pointAt(a.s);
          a.x = p.x;
          a.y = p.y;
        }
      }
    }
    this.sweep();
    this.stats.score = this.score;
  }

  // ---- Touches -----------------------------------------------------------

  /**
   * A finger went down. Picks up the nearest animal, or ships the box under it.
   * `lift` is how far above the touch the animal is carried: a finger hides what
   * is under it, a mouse pointer does not.
   */
  touchDown(touch: number, p: Vec2, lift: number = TUNING.liftY): "grab" | "ship" | "none" {
    if (this.phase === "over" || this.phase === "countdown") return "none";
    let best: Animal | null = null;
    let bestD: number = TUNING.grabRadius;
    for (const a of this.animals) {
      if (a.held || a.gone) continue;
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    const box = this.boxAt(p);
    if (best && box && bestD > TUNING.bodyRadius && Math.abs(p.x - box.x) <= TUNING.boxHalfW && Math.abs(p.y - box.y) <= TUNING.boxHalfH) {
      // Squarely on a box and only near an animal: the box was meant.
      best = null;
    }
    if (best) {
      best.held = true;
      best.touch = touch;
      best.lift = lift;
      this.placeHeld(best, p);
      this.emit({ type: "grab", id: best.id });
      return "grab";
    }
    if (box) {
      if (box.count === 0) {
        this.emit({ type: "emptyTap", slot: box.slot });
        return "none";
      }
      this.ship(box, false, false);
      return "ship";
    }
    return "none";
  }

  /** What a touch at `p` would do, without doing it. For the mouse pointer's shape. */
  peek(p: Vec2): "grab" | "ship" | "none" {
    if (this.phase === "over" || this.phase === "countdown") return "none";
    for (const a of this.animals) {
      if (!a.held && !a.gone && Math.hypot(p.x - a.x, p.y - a.y) < TUNING.grabRadius) return "grab";
    }
    const box = this.boxAt(p);
    return box && box.count > 0 ? "ship" : "none";
  }

  /**
   * The box a tap at `p` is meant for. Taps are sloppy, so the area is generous
   * and neighbours share it by distance. A full box is the one you most likely
   * mean, so it reaches further; an empty box has no reason to be tapped.
   */
  private boxAt(p: Vec2): Box | null {
    let best: Box | null = null;
    let bestD = Infinity;
    for (const b of this.boxes) {
      if (b.swap > 0) continue;
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (Math.abs(dx) > TUNING.tapHalfW || dy < -TUNING.tapUp || dy > TUNING.tapDown) continue;
      const want = b.count >= b.capacity ? 0.6 : b.count === 0 ? 1.5 : 1;
      const d = Math.hypot(dx, dy) * want;
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  touchMove(touch: number, p: Vec2): void {
    const a = this.heldBy(touch);
    if (a) this.placeHeld(a, p);
  }

  /** A finger lifted. Drops the animal into the box under it, or back onto the belt. */
  touchUp(touch: number, p: Vec2): void {
    const a = this.heldBy(touch);
    if (!a) return;
    this.placeHeld(a, p);
    const slot = a.hover;
    a.held = false;
    a.touch = -1;
    a.hover = -1;
    if (slot >= 0) {
      this.resolveDrop(a, this.boxes[slot]);
    } else {
      this.putBack(a);
    }
    this.sweep();
  }

  /** The system took the touch away. The animal goes back to the belt. */
  touchCancel(touch: number): void {
    const a = this.heldBy(touch);
    if (!a) return;
    a.held = false;
    a.touch = -1;
    a.hover = -1;
    this.putBack(a);
    this.sweep();
  }

  // ---- Internals ---------------------------------------------------------

  private emit(e: GameEvent): void {
    this.events.push(e);
  }

  private sweep(): void {
    let any = false;
    for (const a of this.animals) {
      if (a.gone) {
        any = true;
        break;
      }
    }
    if (any) this.animals = this.animals.filter((a) => !a.gone);
  }

  private heldBy(touch: number): Animal | null {
    for (const a of this.animals) {
      if (a.held && a.touch === touch && !a.gone) return a;
    }
    return null;
  }

  private placeHeld(a: Animal, finger: Vec2): void {
    a.x = clamp(finger.x, 12, STAGE_W - 12);
    a.y = clamp(finger.y - a.lift, 16, STAGE_H - 12);
    a.hover = this.boxUnder(a, finger);
  }

  /**
   * The box a held animal would drop into. Some people aim with the animal and
   * some with the fingertip under it, so either one being over the box counts.
   */
  private boxUnder(a: Animal, finger: Vec2): number {
    let best = -1;
    let bestD: number = TUNING.dropRadius;
    for (const b of this.boxes) {
      if (b.swap > 0) continue;
      let d = Math.min(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(finger.x - b.x, finger.y - b.y));
      if (b.species === a.rider) d *= TUNING.homePull;
      if (d < bestD) {
        bestD = d;
        best = b.slot;
      }
    }
    return best;
  }

  private putBack(a: Animal): void {
    if (a.overdue) {
      // Its seat already left the belt, so there is nowhere to put it down.
      this.escape(a);
      return;
    }
    const p = this.paths[a.belt].pointAt(a.s);
    a.x = p.x;
    a.y = p.y;
    this.emit({ type: "release", id: a.id });
  }

  private startRound(round: number): void {
    this.round = round;
    this.stats.round = round;
    this.toSpawn = countForRound(this.depot.curve, round);
    this.spawnTimer = 0.5;
    this.roundFlawless = true;
    this.phase = "spawning";
    this.emit({ type: "roundStart", round });
  }

  private nextGap(): number {
    const c = this.depot.curve;
    const gap = this.rng.range(0.7, 1.5) * gapScaleForRound(c, this.round);
    const v = speedForRound(c, this.round);
    // Two belts share one stream of animals, so each belt sees them half as often.
    const lanes = this.paths.length;
    return Math.max(gap, TUNING.minSpacing / v / lanes);
  }

  private entranceClear(belt: number): boolean {
    for (const a of this.animals) {
      if (!a.gone && a.belt === belt && a.s < TUNING.minSpacing) return false;
    }
    return true;
  }

  private trySpawn(): boolean {
    let belt = -1;
    if (this.paths.length === 1) {
      if (this.entranceClear(0)) belt = 0;
    } else {
      const first = this.rng.int(0, this.paths.length - 1);
      for (let k = 0; k < this.paths.length; k++) {
        const b = (first + k) % this.paths.length;
        if (this.entranceClear(b)) {
          belt = b;
          break;
        }
      }
    }
    if (belt < 0) return false;

    const c = this.depot.curve;
    const active = this.activeSpecies();
    let rider: Rider;
    let gold = false;
    if (this.lastRider !== "pig" && this.rng.chance(pigChanceForRound(c, this.round))) {
      rider = "pig";
    } else {
      let pool = active;
      if (this.sameRun >= 3 && active.length > 1) pool = active.filter((s) => s !== this.lastRider);
      let species = this.rng.pick(pool);
      const goldOnBelt = this.animals.some((a) => a.gold && !a.gone);
      const desperate = this.hearts === 1;
      const chance = c.goldChance * (desperate ? 2 : 1);
      if (this.round >= c.goldFromRound && !goldOnBelt && this.sinceGold >= 10 && this.rng.chance(chance)) {
        gold = true;
        if (desperate && active.includes("elephant") && this.rng.chance(0.5)) species = "elephant";
        if (GOLD_POWER[species] === "heart" && this.hearts >= TUNING.maxHearts) {
          const others = active.filter((s) => GOLD_POWER[s] !== "heart");
          if (others.length > 0) species = this.rng.pick(others);
        }
      }
      rider = species;
    }

    if (rider === this.lastRider) this.sameRun++;
    else this.sameRun = 1;
    this.lastRider = rider;
    this.sinceGold = gold ? 0 : this.sinceGold + 1;

    const start = this.paths[belt].pointAt(0);
    const a: Animal = {
      id: this.nextId++,
      rider,
      gold,
      belt,
      s: 0,
      x: start.x,
      y: start.y,
      held: false,
      touch: -1,
      overdue: false,
      hover: -1,
      lift: TUNING.liftY,
      gone: false,
    };
    this.animals.push(a);
    this.emit({ type: "spawn", id: a.id });
    return true;
  }

  private escape(a: Animal): void {
    a.gone = true;
    a.held = false;
    if (a.rider === "pig") {
      const points = TUNING.pointsPig * this.mult;
      this.score += points;
      this.stats.pigsPassed++;
      this.emit({ type: "pigPassed", id: a.id, points });
    } else if (a.gold) {
      this.emit({ type: "goldMissed", id: a.id });
    } else if (this.mercy > 0) {
      this.emit({ type: "escaped", id: a.id, forgiven: true });
    } else {
      this.stats.escaped++;
      this.emit({ type: "escaped", id: a.id, forgiven: false });
      this.mercy = TUNING.mercyTime;
      this.loseHeart("escaped");
    }
  }

  private resolveDrop(a: Animal, b: Box): void {
    a.gone = true;
    if (a.rider === "pig") {
      this.stats.pigsBoxed++;
      this.emit({ type: "pigBoxed", id: a.id, slot: b.slot });
      this.loseHeart("pigBoxed");
      return;
    }
    if (a.rider !== b.species) {
      this.stats.wrong++;
      this.emit({ type: "wrongBox", id: a.id, slot: b.slot });
      this.loseHeart("wrongBox");
      return;
    }
    if (b.count >= b.capacity) {
      this.stats.overfills++;
      this.emit({ type: "overfill", id: a.id, slot: b.slot });
      this.replaceBox(b, this.nextCapacity());
      this.loseHeart("overfill");
      return;
    }
    b.count++;
    this.stats.boxed[b.species]++;
    this.addStreak();
    let points = TUNING.pointsDrop * this.mult;
    if (a.gold) {
      points += TUNING.pointsGold * this.mult;
      this.stats.goldBoxed++;
    }
    this.score += points;
    this.emit({ type: "boxed", id: a.id, slot: b.slot, points, gold: a.gold, full: b.count >= b.capacity });
    if (a.gold) this.activate(GOLD_POWER[b.species]);
  }

  private ship(b: Box, auto: boolean, forcePerfect: boolean): void {
    const perfect = forcePerfect || b.count >= b.capacity;
    const points = (perfect ? TUNING.pointsPerfect * b.capacity : TUNING.pointsPartial * b.count) * this.mult;
    this.score += points;
    this.stats.shipped++;
    if (perfect) this.stats.perfects++;
    this.emit({
      type: "ship",
      slot: b.slot,
      count: b.count,
      capacity: b.capacity,
      perfect,
      points,
      species: b.species,
      auto,
    });
    this.replaceBox(b, auto ? TUNING.maxCapacity : this.nextCapacity());
  }

  private replaceBox(b: Box, capacity: number): void {
    b.count = 0;
    b.capacity = capacity;
    b.swap = TUNING.swapTime;
    b.serial++;
    // Anything hovering over the old box has nothing to land in until the new one arrives.
    for (const a of this.animals) {
      if (a.hover === b.slot) a.hover = -1;
    }
  }

  private nextCapacity(): number {
    return this.rng.weighted(capacityWeights(this.depot.curve, Math.max(1, this.round))) + 1;
  }

  private addStreak(): void {
    const before = streakMultiplier(this.streak);
    this.streak++;
    if (this.streak > this.stats.bestStreak) this.stats.bestStreak = this.streak;
    const after = streakMultiplier(this.streak);
    this.emit({ type: "streak", streak: this.streak, mult: after, up: after > before });
  }

  private loseHeart(reason: LossReason): void {
    if (this.phase === "over") return;
    this.hearts--;
    this.stats.heartsLost++;
    this.roundFlawless = false;
    if (this.streak > 0) {
      this.emit({ type: "streakLost", was: this.streak });
      this.streak = 0;
    }
    this.emit({ type: "heartLost", reason, hearts: this.hearts });
    if (this.hearts <= 0) {
      this.phase = "over";
      this.stats.score = this.score;
      this.stats.round = this.round;
      for (const a of this.animals) {
        a.held = false;
        a.touch = -1;
      }
      this.emit({ type: "gameOver", score: this.score, round: this.round });
    }
  }

  private activate(power: PowerUp): void {
    this.stats.powers[power]++;
    switch (power) {
      case "freeze":
        this.freeze = TUNING.freezeTime;
        this.emit({ type: "powerStart", power, time: TUNING.freezeTime });
        break;
      case "roar":
        this.roar = TUNING.roarTime;
        this.emit({ type: "powerStart", power, time: TUNING.roarTime });
        break;
      case "heart":
        this.emit({ type: "powerStart", power, time: 0 });
        if (this.hearts < TUNING.maxHearts) {
          this.hearts++;
          this.emit({ type: "heartGained", hearts: this.hearts });
        } else {
          const points = TUNING.pointsHeartBonus * this.mult;
          this.score += points;
          this.emit({ type: "bonus", points, label: "BONUS!" });
        }
        break;
      case "fresh":
        this.emit({ type: "powerStart", power, time: 0 });
        for (const b of this.boxes) {
          if (b.swap > 0) continue;
          if (b.count > 0) this.ship(b, true, true);
          else this.replaceBox(b, TUNING.maxCapacity);
        }
        break;
    }
  }
}
