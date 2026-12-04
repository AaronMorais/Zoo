// Everything that defines the game as data: who rides the belt, what the
// depots look like, and the numbers that set the pace.

import { Vec2, v2 } from "./geom";

/** The four animals that have a box. These are the originals from 2012. */
export type Species = "penguin" | "elephant" | "hippo" | "lion";
/** Anything that can ride the belt. The pig never has a box. */
export type Rider = Species | "pig";
export type PowerUp = "freeze" | "heart" | "fresh" | "roar";
export type DepotId = "classic" | "twin" | "bend";
export type ThemeId = "day" | "sunset" | "night";

export const SPECIES: readonly Species[] = ["penguin", "lion", "hippo", "elephant"];
export const RIDERS: readonly Rider[] = ["penguin", "lion", "hippo", "elephant", "pig"];

export const RIDER_INFO: Record<Rider, { name: string; plural: string }> = {
  penguin: { name: "Penguin", plural: "penguins" },
  lion: { name: "Lion", plural: "lions" },
  hippo: { name: "Hippo", plural: "hippos" },
  elephant: { name: "Elephant", plural: "elephants" },
  pig: { name: "Pig", plural: "pigs" },
};

/** Box a gold animal in its own box to set off its power. */
export const GOLD_POWER: Record<Species, PowerUp> = {
  penguin: "freeze",
  elephant: "heart",
  hippo: "fresh",
  lion: "roar",
};

export const POWER_INFO: Record<PowerUp, { name: string; text: string }> = {
  freeze: { name: "Penguin Freeze", text: "The belt stops for 5 seconds" },
  heart: { name: "Big Heart", text: "+1 life" },
  fresh: { name: "Hippo Stomp", text: "All boxes shipped" },
  roar: { name: "Lion Roar", text: "Double points for 10 seconds" },
};

/** The numbers that never change from depot to depot. */
export const TUNING = {
  hearts: 3,
  maxHearts: 5,
  /** How close a touch must be to an animal to pick it up. */
  grabRadius: 50,
  /** A touch this close to an animal is on its body, whatever else is under it. */
  bodyRadius: 30,
  /** How close a held animal (or the finger carrying it) must be to a box centre to drop into it. */
  dropRadius: 66,
  /** The right box pulls a little harder than the others, so a near miss lands where it was meant to. */
  homePull: 0.85,
  /** A held animal floats this far above a finger so you can see it. A mouse carries it dead centre. */
  liftY: 36,
  /** The box itself. */
  boxHalfW: 54,
  boxHalfH: 52,
  /** How far from a box centre a tap still counts. Fingers land low, so there is more room below. */
  tapHalfW: 72,
  tapUp: 60,
  tapDown: 78,
  /** Seconds a slot is empty while a shipped box is swapped for a new one. */
  swapTime: 0.5,
  freezeTime: 5,
  roarTime: 10,
  /** After an animal escapes, further escapes are forgiven for this long. */
  mercyTime: 0.7,
  countdownStep: 0.75,
  intermission: 2.0,
  /** Minimum distance between two animals entering the same belt. */
  minSpacing: 80,
  maxCapacity: 6,
  pointsDrop: 10,
  pointsPartial: 5,
  pointsPerfect: 25,
  pointsGold: 50,
  pointsPig: 15,
  pointsRound: 50,
  pointsHeartBonus: 100,
  /** Streak needed for x1, x2, x3, x4, x5. */
  streakTiers: [0, 6, 14, 26, 42],
} as const;

export const STREAK_WORDS = ["", "NICE!", "GREAT!", "AMAZING!", "WILD!"];

/** How a depot gets harder round by round. */
export interface Curve {
  /** Belt speed in round 1, units per second. */
  speed0: number;
  speedGrowth: number;
  speedMax: number;
  /** Multiplier on the random 0.7 to 1.5 second gap between animals. */
  gap0: number;
  gapDecay: number;
  gapMin: number;
  /** Animals in round 1, extra per round, and the ceiling. */
  count0: number;
  countStep: number;
  countMax: number;
  /** How many species ride in round 1, round 2, and so on (last value repeats). */
  speciesByRound: number[];
  pigFromRound: number;
  pigChance: number;
  pigChanceMax: number;
  goldFromRound: number;
  goldChance: number;
  /** Rounds earlier that small boxes start to show up. */
  capacityShift: number;
}

export interface DepotDef {
  id: DepotId;
  name: string;
  blurb: string;
  theme: ThemeId;
  /** Rank needed to play here. */
  unlockRank: number;
  belts: { corners: Vec2[]; radius: number }[];
  boxes: { x: number; y: number; species: Species }[];
  curve: Curve;
}

const classicCurve: Curve = {
  speed0: 90,
  speedGrowth: 1.09,
  speedMax: 330,
  gap0: 1.7,
  gapDecay: 0.915,
  gapMin: 0.5,
  count0: 4,
  countStep: 1.5,
  countMax: 30,
  speciesByRound: [2, 3, 4],
  pigFromRound: 4,
  pigChance: 0.07,
  pigChanceMax: 0.14,
  goldFromRound: 3,
  goldChance: 0.05,
  capacityShift: 0,
};

export const DEPOTS: Record<DepotId, DepotDef> = {
  // The original layout: the belt climbs, crosses the top and comes back
  // down around four boxes in the middle.
  classic: {
    id: "classic",
    name: "Jungle Depot",
    blurb: "One belt, four boxes. Start here!",
    theme: "day",
    unlockRank: 1,
    belts: [
      {
        corners: [v2(34, 312), v2(175, 312), v2(175, 96), v2(625, 96), v2(625, 312), v2(766, 312)],
        radius: 46,
      },
    ],
    boxes: [
      { x: 335, y: 200, species: "hippo" },
      { x: 465, y: 200, species: "elephant" },
      { x: 335, y: 312, species: "penguin" },
      { x: 465, y: 312, species: "lion" },
    ],
    curve: classicCurve,
  },
  // Two straight belts running in opposite directions with the boxes between them.
  twin: {
    id: "twin",
    name: "Twin Lanes",
    blurb: "Two belts at once. Good luck!",
    theme: "sunset",
    unlockRank: 4,
    belts: [
      { corners: [v2(34, 104), v2(766, 104)], radius: 0 },
      { corners: [v2(766, 326), v2(34, 326)], radius: 0 },
    ],
    boxes: [
      { x: 232, y: 215, species: "penguin" },
      { x: 344, y: 215, species: "lion" },
      { x: 456, y: 215, species: "hippo" },
      { x: 568, y: 215, species: "elephant" },
    ],
    curve: {
      ...classicCurve,
      speed0: 56,
      speedMax: 205,
      gap0: 1.6,
      speciesByRound: [3, 4],
      pigFromRound: 3,
      goldFromRound: 2,
      capacityShift: 1,
    },
  },
  // One long belt that dips through the middle, with the boxes spread out.
  bend: {
    id: "bend",
    name: "Big Bend",
    blurb: "One long belt. Boxes everywhere!",
    theme: "night",
    unlockRank: 8,
    belts: [
      {
        corners: [v2(34, 104), v2(230, 104), v2(230, 318), v2(570, 318), v2(570, 104), v2(766, 104)],
        radius: 46,
      },
    ],
    boxes: [
      { x: 110, y: 270, species: "penguin" },
      { x: 345, y: 196, species: "lion" },
      { x: 455, y: 196, species: "hippo" },
      { x: 690, y: 270, species: "elephant" },
    ],
    curve: {
      ...classicCurve,
      speed0: 94,
      gap0: 1.6,
      speciesByRound: [4],
      pigFromRound: 2,
      goldFromRound: 2,
      capacityShift: 2,
    },
  },
};

export const DEPOT_ORDER: readonly DepotId[] = ["classic", "twin", "bend"];

/** Belt speed in a given round. Keeps creeping up slowly after the cap. */
export function speedForRound(c: Curve, round: number): number {
  const raw = c.speed0 * Math.pow(c.speedGrowth, round - 1);
  if (raw <= c.speedMax) return raw;
  const over = Math.log(raw / c.speedMax) / Math.log(c.speedGrowth);
  return c.speedMax * (1 + 0.01 * over);
}

/** Spawn gap multiplier in a given round. Past the cap it keeps tightening, slowly, so every run ends. */
export function gapScaleForRound(c: Curve, round: number): number {
  const raw = c.gap0 * Math.pow(c.gapDecay, round - 1);
  if (raw >= c.gapMin) return raw;
  const over = Math.log(c.gapMin / raw) / Math.log(1 / c.gapDecay);
  return Math.max(c.gapMin * 0.6, c.gapMin * Math.pow(0.96, over));
}

export function countForRound(c: Curve, round: number): number {
  return Math.min(c.countMax, Math.round(c.count0 + c.countStep * (round - 1)));
}

export function speciesCountForRound(c: Curve, round: number): number {
  const i = Math.min(round - 1, c.speciesByRound.length - 1);
  return c.speciesByRound[i];
}

export function pigChanceForRound(c: Curve, round: number): number {
  if (round < c.pigFromRound) return 0;
  return Math.min(c.pigChanceMax, c.pigChance + 0.006 * (round - c.pigFromRound));
}

/** Weights for box sizes 1 to 6. Early rounds get roomy boxes. */
export function capacityWeights(c: Curve, round: number): number[] {
  const r = round + c.capacityShift;
  if (r <= 2) return [0, 0, 0, 3, 3, 0];
  if (r <= 5) return [0, 0, 2, 3, 3, 2];
  if (r <= 9) return [0, 2, 3, 3, 3, 2];
  return [1, 2, 3, 3, 3, 2];
}

/** The score multiplier (1 to 5) a streak has earned. */
export function streakMultiplier(streak: number): number {
  let m = 1;
  for (let i = 1; i < TUNING.streakTiers.length; i++) {
    if (streak >= TUNING.streakTiers[i]) m = i + 1;
  }
  return m;
}
