// Everything the game remembers between runs: best scores, rank, missions,
// hats and settings. Pure data and pure functions, saved as one JSON blob.

import { DEPOTS, DEPOT_ORDER, DepotId, RIDER_INFO, SPECIES, Species } from "./defs";
import { RNG } from "./rng";
import { RunStats } from "./sim";

// ---- Ranks ---------------------------------------------------------------

export const RANK_TITLES = [
  "Box Folder",
  "Tape Wrangler",
  "Label Licker",
  "Crate Mate",
  "Parcel Pro",
  "Belt Buddy",
  "Sorting Star",
  "Crate Captain",
  "Stamp Champ",
  "Belt Boss",
  "Cargo Whiz",
  "Depot Chief",
  "Shipping Wizard",
  "Freight Legend",
  "Zoo Mogul",
  "Jungle Boss",
];
export const MAX_RANK = RANK_TITLES.length;

/** XP needed to go from `rank` to the next one. */
export function xpToNext(rank: number): number {
  return 200 + 100 * (rank - 1);
}

export interface RankInfo {
  rank: number;
  title: string;
  /** XP earned inside the current rank. */
  into: number;
  /** XP the current rank needs in total. 0 at the top rank. */
  need: number;
}

export function rankForXp(xp: number): RankInfo {
  let rank = 1;
  let left = xp;
  while (rank < MAX_RANK && left >= xpToNext(rank)) {
    left -= xpToNext(rank);
    rank++;
  }
  return { rank, title: RANK_TITLES[rank - 1], into: rank >= MAX_RANK ? 0 : left, need: rank >= MAX_RANK ? 0 : xpToNext(rank) };
}

// ---- Hats ----------------------------------------------------------------

export interface HatDef {
  id: string;
  name: string;
  /** Rank that unlocks it. */
  rank: number;
}

export const HATS: readonly HatDef[] = [
  { id: "none", name: "No Hat", rank: 1 },
  { id: "party", name: "Party Hat", rank: 2 },
  { id: "hardhat", name: "Hard Hat", rank: 3 },
  { id: "cap", name: "TapA Cap", rank: 5 },
  { id: "bow", name: "Big Bow", rank: 6 },
  { id: "tophat", name: "Top Hat", rank: 7 },
  { id: "chef", name: "Chef Hat", rank: 9 },
  { id: "cowboy", name: "Cowboy Hat", rank: 10 },
  { id: "propeller", name: "Propeller Beanie", rank: 11 },
  { id: "viking", name: "Viking Helmet", rank: 12 },
  { id: "wizard", name: "Wizard Hat", rank: 13 },
  { id: "pirate", name: "Pirate Hat", rank: 14 },
  { id: "grad", name: "Grad Cap", rank: 15 },
  { id: "crown", name: "Crown", rank: 16 },
];

export interface Unlock {
  kind: "hat" | "depot";
  id: string;
  name: string;
}

/** What a rank hands out when you reach it. */
export function unlocksAtRank(rank: number): Unlock[] {
  const out: Unlock[] = [];
  for (const h of HATS) if (h.rank === rank && h.id !== "none") out.push({ kind: "hat", id: h.id, name: h.name });
  for (const id of DEPOT_ORDER) {
    if (DEPOTS[id].unlockRank === rank && rank > 1) out.push({ kind: "depot", id, name: DEPOTS[id].name });
  }
  return out;
}

/** The next rank above `rank` that unlocks something, with what it unlocks. */
export function nextUnlock(rank: number): { rank: number; unlocks: Unlock[] } | null {
  for (let r = rank + 1; r <= MAX_RANK; r++) {
    const u = unlocksAtRank(r);
    if (u.length > 0) return { rank: r, unlocks: u };
  }
  return null;
}

// ---- Missions ------------------------------------------------------------

export type MissionKind =
  | "boxSpecies"
  | "perfects"
  | "perfectsRun"
  | "reachRound"
  | "scoreRun"
  | "streakRun"
  | "pigs"
  | "gold"
  | "flawless"
  | "ship"
  | "cleanStart";

export interface Mission {
  seq: number;
  kind: MissionKind;
  target: number;
  progress: number;
  xp: number;
  species?: Species;
}

const TARGETS: Record<MissionKind, number[]> = {
  boxSpecies: [15, 25, 40, 60, 80, 100],
  perfects: [5, 10, 15, 25, 35, 50],
  perfectsRun: [3, 5, 8, 12, 16, 20],
  reachRound: [4, 6, 8, 10, 12, 14],
  scoreRun: [3000, 8000, 15000, 25000, 40000, 60000],
  streakRun: [10, 20, 30, 45, 60, 80],
  pigs: [3, 6, 10, 15, 25, 40],
  gold: [2, 3, 5, 8, 12, 16],
  flawless: [3, 6, 10, 15, 20, 30],
  ship: [10, 20, 35, 50, 75, 100],
  cleanStart: [2, 3, 5, 7, 9, 11],
};

/** Missions scored on a single run (the best run counts), not added up over time. */
const SINGLE_RUN: ReadonlySet<MissionKind> = new Set<MissionKind>([
  "perfectsRun",
  "reachRound",
  "scoreRun",
  "streakRun",
  "cleanStart",
]);

const KINDS = Object.keys(TARGETS) as MissionKind[];

export function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function missionText(m: Mission): string {
  const n = fmt(m.target);
  switch (m.kind) {
    case "boxSpecies":
      return `Box ${n} ${RIDER_INFO[m.species ?? "penguin"].plural}`;
    case "perfects":
      return `Ship ${n} Perfect Packs`;
    case "perfectsRun":
      return `Ship ${n} Perfect Packs in one run`;
    case "reachRound":
      return `Reach round ${n}`;
    case "scoreRun":
      return `Score ${n} in one run`;
    case "streakRun":
      return `Get a streak of ${n}`;
    case "pigs":
      return `Let ${n} pigs ride past`;
    case "gold":
      return `Box ${n} gold animals`;
    case "flawless":
      return `Clear ${n} rounds without losing a life`;
    case "ship":
      return `Ship ${n} boxes`;
    case "cleanStart":
      return `Clear ${n} rounds before losing a life`;
  }
}

/** Builds mission number `seq`. Later missions ask for more and pay more. */
export function makeMission(seq: number, avoid: MissionKind[]): Mission {
  // The first three are always the same gentle introduction.
  if (seq === 0) return { seq, kind: "boxSpecies", species: "penguin", target: 12, progress: 0, xp: 100 };
  if (seq === 1) return { seq, kind: "perfects", target: 3, progress: 0, xp: 100 };
  if (seq === 2) return { seq, kind: "reachRound", target: 4, progress: 0, xp: 100 };
  const rng = new RNG(0x9e3779b9 ^ (seq * 2654435761));
  const tier = Math.min(5, Math.floor((seq - 3) / 4));
  const pool = KINDS.filter((k) => !avoid.includes(k));
  const kind = rng.pick(pool.length > 0 ? pool : KINDS);
  const m: Mission = {
    seq,
    kind,
    target: TARGETS[kind][tier],
    progress: 0,
    xp: (SINGLE_RUN.has(kind) ? 130 : 110) + 30 * tier,
  };
  if (kind === "boxSpecies") m.species = rng.pick(SPECIES);
  return m;
}

/** How much one run adds to (or, for single-run missions, sets) a mission's progress. */
export function missionProgress(m: Mission, s: RunStats): number {
  switch (m.kind) {
    case "boxSpecies":
      return m.progress + s.boxed[m.species ?? "penguin"];
    case "perfects":
      return m.progress + s.perfects;
    case "pigs":
      return m.progress + s.pigsPassed;
    case "gold":
      return m.progress + s.goldBoxed;
    case "flawless":
      return m.progress + s.flawlessRounds;
    case "ship":
      return m.progress + s.shipped;
    case "perfectsRun":
      return Math.max(m.progress, s.perfects);
    case "reachRound":
      return Math.max(m.progress, s.round);
    case "scoreRun":
      return Math.max(m.progress, s.score);
    case "streakRun":
      return Math.max(m.progress, s.bestStreak);
    case "cleanStart":
      return Math.max(m.progress, s.cleanRounds);
  }
}

// ---- The save file ---------------------------------------------------------

export interface Settings {
  music: boolean;
  sfx: boolean;
  haptics: boolean;
}

/** The hidden menu: tap the logo five times. */
export interface Secret {
  /** Every level and hat is open, whatever the rank. */
  everything: boolean;
  /** Shows the frame rate during play. */
  meter: boolean;
}

export interface Totals {
  runs: number;
  time: number;
  boxed: Record<Species, number>;
  pigs: number;
  gold: number;
  perfects: number;
  shipped: number;
  bestStreak: number;
}

export interface Profile {
  v: 1;
  xp: number;
  best: Partial<Record<DepotId, number>>;
  bestRound: Partial<Record<DepotId, number>>;
  missions: Mission[];
  missionSeq: number;
  missionsDone: number;
  hat: string;
  depot: DepotId;
  totals: Totals;
  settings: Settings;
  /** One-time hints the player has already seen. */
  tips: Record<string, boolean>;
  secret: Secret;
}

export function newProfile(): Profile {
  return {
    v: 1,
    xp: 0,
    best: {},
    bestRound: {},
    missions: [makeMission(0, []), makeMission(1, []), makeMission(2, [])],
    missionSeq: 3,
    missionsDone: 0,
    hat: "none",
    depot: "classic",
    totals: {
      runs: 0,
      time: 0,
      boxed: { penguin: 0, elephant: 0, hippo: 0, lion: 0 },
      pigs: 0,
      gold: 0,
      perfects: 0,
      shipped: 0,
      bestStreak: 0,
    },
    settings: { music: true, sfx: true, haptics: true },
    tips: {},
    secret: { everything: false, meter: false },
  };
}

/** Reads a saved profile, filling in anything missing so old saves keep working. */
export function loadProfile(json: string | null | undefined): Profile {
  const fresh = newProfile();
  if (!json) return fresh;
  try {
    const raw = JSON.parse(json) as Partial<Profile>;
    if (!raw || typeof raw !== "object" || raw.v !== 1) return fresh;
    const p: Profile = {
      ...fresh,
      ...raw,
      totals: { ...fresh.totals, ...(raw.totals ?? {}), boxed: { ...fresh.totals.boxed, ...(raw.totals?.boxed ?? {}) } },
      settings: { ...fresh.settings, ...(raw.settings ?? {}) },
      best: { ...(raw.best ?? {}) },
      bestRound: { ...(raw.bestRound ?? {}) },
      tips: { ...(raw.tips ?? {}) },
      secret: { ...fresh.secret, ...(raw.secret ?? {}) },
    };
    if (!Array.isArray(p.missions) || p.missions.length !== 3) {
      p.missions = fresh.missions;
      p.missionSeq = 3;
    }
    if (typeof p.xp !== "number" || !Number.isFinite(p.xp) || p.xp < 0) p.xp = 0;
    if (!(p.depot in DEPOTS)) p.depot = "classic";
    if (!depotUnlocked(p, p.depot)) p.depot = "classic";
    if (!hatUnlocked(p, p.hat)) p.hat = "none";
    return p;
  } catch {
    return fresh;
  }
}

export interface MissionResult {
  mission: Mission;
  before: number;
  after: number;
  completed: boolean;
}

export interface RunSummary {
  depot: DepotId;
  score: number;
  round: number;
  best: number;
  newBest: boolean;
  missions: MissionResult[];
  xpFromScore: number;
  xpFromMissions: number;
  rankBefore: RankInfo;
  rankAfter: RankInfo;
  unlocks: Unlock[];
}

/** Folds a finished run into the profile and reports what changed. */
export function applyRun(p: Profile, depot: DepotId, s: RunStats): RunSummary {
  const rankBefore = rankForXp(p.xp);
  const previousBest = p.best[depot] ?? 0;
  const newBest = s.score > previousBest && s.score > 0;
  if (newBest) p.best[depot] = s.score;
  if (s.round > (p.bestRound[depot] ?? 0)) p.bestRound[depot] = s.round;

  p.totals.runs++;
  p.totals.time += s.time;
  for (const sp of SPECIES) p.totals.boxed[sp] += s.boxed[sp];
  p.totals.pigs += s.pigsPassed;
  p.totals.gold += s.goldBoxed;
  p.totals.perfects += s.perfects;
  p.totals.shipped += s.shipped;
  p.totals.bestStreak = Math.max(p.totals.bestStreak, s.bestStreak);

  const xpFromScore = Math.floor(s.score / 60);
  let xpFromMissions = 0;
  const results: MissionResult[] = [];
  const next: Mission[] = [];
  for (const m of p.missions) {
    const before = m.progress;
    const after = Math.min(m.target, missionProgress(m, s));
    const completed = after >= m.target;
    results.push({ mission: { ...m, progress: after }, before, after, completed });
    if (completed) {
      xpFromMissions += m.xp;
      p.missionsDone++;
    } else {
      next.push({ ...m, progress: after });
    }
  }
  while (next.length < 3) {
    next.push(
      makeMission(
        p.missionSeq++,
        next.map((m) => m.kind),
      ),
    );
  }
  p.missions = next;

  p.xp += xpFromScore + xpFromMissions;
  const rankAfter = rankForXp(p.xp);
  const unlocks: Unlock[] = [];
  for (let r = rankBefore.rank + 1; r <= rankAfter.rank; r++) unlocks.push(...unlocksAtRank(r));

  return {
    depot,
    score: s.score,
    round: s.round,
    best: Math.max(previousBest, s.score),
    newBest,
    missions: results,
    xpFromScore,
    xpFromMissions,
    rankBefore,
    rankAfter,
    unlocks,
  };
}

export function hatUnlocked(p: Profile, id: string): boolean {
  const h = HATS.find((x) => x.id === id);
  return !!h && (p.secret.everything || h.rank <= rankForXp(p.xp).rank);
}

export function depotUnlocked(p: Profile, id: DepotId): boolean {
  return id in DEPOTS && (p.secret.everything || DEPOTS[id].unlockRank <= rankForXp(p.xp).rank);
}
