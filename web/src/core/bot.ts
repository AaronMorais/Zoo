// A pretend player. Used by the tests to check the difficulty curve and by
// the app's demo mode (screenshots, the attract loop on the title screen).

import { TUNING } from "./defs";
import { RNG } from "./rng";
import { Animal, GameSim } from "./sim";

export interface BotSkill {
  /** How many fingers work at once. */
  hands: number;
  /** Seconds each finger needs to spot, grab, carry and drop one animal. */
  actionTime: number;
  /** Seconds to notice a full box and tap it. */
  tapTime: number;
  /** Chance of dropping an animal into the wrong box. */
  mistake: number;
  /** How far along the belt (0 to 1) an animal rides before this player reaches for it. */
  wait?: number;
}

export const BOT_SKILLS: Record<string, BotSkill> = {
  novice: { hands: 1, actionTime: 1.3, tapTime: 0.6, mistake: 0.04 },
  casual: { hands: 1, actionTime: 1.0, tapTime: 0.45, mistake: 0.02 },
  good: { hands: 1, actionTime: 0.72, tapTime: 0.35, mistake: 0.01 },
  expert: { hands: 2, actionTime: 1.0, tapTime: 0.3, mistake: 0.005 },
  // Quick hands that let the belt fill up first. Used for screenshots.
  show: { hands: 2, actionTime: 0.5, tapTime: 0.3, mistake: 0, wait: 0.55 },
};

export class Bot {
  private busy: number[];
  private rng: RNG;

  constructor(
    private sim: GameSim,
    private skill: BotSkill,
    seed = 7,
  ) {
    this.busy = new Array(skill.hands).fill(0.3);
    this.rng = new RNG(seed);
  }

  step(dt: number): void {
    if (this.sim.over) return;
    for (let h = 0; h < this.busy.length; h++) {
      this.busy[h] -= dt;
      if (this.busy[h] <= 0) this.busy[h] = this.act(900 + h);
    }
  }

  /** Does one thing with one finger and returns how long that finger is busy. */
  private act(touch: number): number {
    const sim = this.sim;
    if (sim.phase === "countdown") return 0.1;

    // A full box blocks its species, so shipping comes first.
    for (const b of sim.boxes) {
      if (b.swap === 0 && b.count >= b.capacity) {
        sim.touchDown(touch, { x: b.x, y: b.y });
        sim.touchUp(touch, { x: b.x, y: b.y });
        return this.skill.tapTime;
      }
    }

    // Then the animal closest to escaping that has somewhere to go.
    const waiting: Animal[] = sim.animals
      .filter((a) => !a.held && a.rider !== "pig" && a.s > Math.max(50, (this.skill.wait ?? 0) * sim.paths[a.belt].length))
      .sort((a, b) => sim.paths[a.belt].length - a.s - (sim.paths[b.belt].length - b.s));
    for (const a of waiting) {
      const home = sim.boxes.find((b) => b.species === a.rider);
      if (!home || home.swap > 0 || home.count >= home.capacity) continue;
      let target = home;
      if (this.rng.chance(this.skill.mistake)) target = this.rng.pick(sim.boxes.filter((b) => b.swap === 0));
      const finger = { x: target.x, y: target.y + TUNING.liftY };
      sim.touchDown(touch, { x: a.x, y: a.y });
      sim.touchMove(touch, finger);
      sim.touchUp(touch, finger);
      return this.skill.actionTime;
    }
    return 0.05;
  }
}

/** Plays one whole run and returns the sim when it ends (or after `maxTime` seconds). */
export function playRun(sim: GameSim, skill: BotSkill, seed = 7, maxTime = 1800): GameSim {
  const bot = new Bot(sim, skill, seed);
  const dt = 1 / 60;
  while (!sim.over && sim.time < maxTime) {
    bot.step(dt);
    sim.step(dt);
    sim.drain();
  }
  return sim;
}
