import type { CategoryId, Entity, Prompt } from "@/data/schema";
import { hashString, mulberry32 } from "./dailySeed";
import { scoreRound, type GhostRound } from "./resolver";

/* ---------- Divisions ---------- */

export interface Division {
  id: number;
  name: string;
  short: string;
  min: number;
  /** Exclusive upper bound; Infinity for the top division. */
  max: number;
  color: string;
}

export const DIVISIONS: Division[] = [
  { id: 0, name: "Incoming Admit", short: "Admit", min: 0, max: 800, color: "#64748B" },
  { id: 1, name: "Telegraph Pedestrian", short: "Telegraph", min: 800, max: 1100, color: "#D9381E" },
  { id: 2, name: "Soda Hall All-Nighter", short: "Soda", min: 1100, max: 1400, color: "#0E7490" },
  { id: 3, name: "Gourmet Ghetto Regular", short: "Gourmet", min: 1400, max: 1700, color: "#B45309" },
  { id: 4, name: "Grizzly Peak Sunsetter", short: "Grizzly", min: 1700, max: 2000, color: "#C2410C" },
  { id: 5, name: "Co-op Kitchen Legend", short: "Co-op", min: 2000, max: 2300, color: "#2E6F40" },
  { id: 6, name: "Chancellor of Niche", short: "Chancellor", min: 2300, max: Infinity, color: "#003262" },
];

export const STARTING_MMR = 700;

export function divisionFor(mmr: number): Division {
  return DIVISIONS.find((d) => mmr >= d.min && mmr < d.max) ?? DIVISIONS[0];
}

/** 0..1 progress through the current division. */
export function divisionProgress(mmr: number): number {
  const d = divisionFor(mmr);
  if (!Number.isFinite(d.max)) return Math.min(1, (mmr - d.min) / 400);
  return Math.min(1, Math.max(0, (mmr - d.min) / (d.max - d.min)));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Score a division is expected to post on a seven-prompt Daily Climb. */
export function expectedDailyScore(mmr: number): number {
  return 170 + divisionFor(mmr).id * 45;
}

/** Ranked Daily Climb: always a gain, +15 to +45 LP by score against division expectation. */
export function dailyDelta(score: number, mmr: number): number {
  return clamp(Math.round(30 + (score - expectedDailyScore(mmr)) / 7), 15, 45);
}

/** Ranked Gauntlet: standard Elo exchange against the ghost's rating. */
export function gauntletDelta(playerMmr: number, ghostMmr: number, outcome: 0 | 0.5 | 1): number {
  const expected = 1 / (1 + 10 ** ((ghostMmr - playerMmr) / 400));
  const raw = Math.round(36 * (outcome - expected));
  if (outcome === 1) return Math.max(8, raw);
  if (outcome === 0) return Math.min(-8, raw);
  return raw;
}

/* ---------- Ghost rivals ---------- */

export type Faction = "Southside" | "Northside" | "Elmwood" | "Downtown" | "Hills";
export const FACTIONS: Faction[] = ["Southside", "Northside", "Elmwood", "Downtown", "Hills"];

export interface GhostPersona {
  handle: string;
  blurb: string;
  faction: Faction;
  /** Categories where this ghost digs deeper. */
  strengths: CategoryId[];
  /** Typical seconds to lock an answer. */
  pace: number;
  /** MMR offset from the player when matched. */
  offset: number;
  taunt: string;
}

export const GHOSTS: GhostPersona[] = [
  {
    handle: "@eecs_sleep_deprived",
    blurb: "Lives in Soda 271. Knows every building, forgets every meal.",
    faction: "Northside",
    strengths: ["campus", "lore"],
    pace: 5,
    offset: 60,
    taunt: "submitted before you finished reading. again.",
  },
  {
    handle: "@elmwood_flaneur",
    blurb: "Walks College Ave end to end. Has opinions about every bookstore.",
    faction: "Elmwood",
    strengths: ["culture", "coffee"],
    pace: 11,
    offset: 0,
    taunt: "took their time. it was worth it.",
  },
  {
    handle: "@tilden_trail_runner",
    blurb: "Fire Trails at dawn, Nimitz Way by noon. Owns three headlamps.",
    faction: "Hills",
    strengths: ["outdoors", "life"],
    pace: 7,
    offset: -40,
    taunt: "answered mid-stride.",
  },
  {
    handle: "@northside_coffee_snob",
    blurb: "Will not drink it if it was roasted more than nine days ago.",
    faction: "Northside",
    strengths: ["coffee", "eats"],
    pace: 9,
    offset: 30,
    taunt: "already knew the roaster.",
  },
  {
    handle: "@co_op_head_cook",
    blurb: "Feeds 120 housemates from a 40-quart pot. Counterculture historian.",
    faction: "Southside",
    strengths: ["life", "culture", "eats"],
    pace: 8,
    offset: 90,
    taunt: "learned that one at a house council.",
  },
];

export interface GhostMatch {
  persona: GhostPersona;
  mmr: number;
}

export function pickGhost(playerMmr: number): GhostMatch {
  const persona = GHOSTS[Math.floor(Math.random() * GHOSTS.length)];
  const mmr = Math.max(350, Math.round(playerMmr + persona.offset + (Math.random() * 2 - 1) * 110));
  return { persona, mmr };
}

/** One simulated ghost turn: pick a tier by skill, pick an entity in it, clock a lock time. */
export function ghostTurn(match: GhostMatch, prompt: Prompt, rand: () => number = Math.random): GhostRound {
  const strong = match.persona.strengths.includes(prompt.category);
  const s = clamp((match.mmr - 400) / 2000 + (strong ? 0.15 : 0), 0, 1);
  const elapsed = Math.round(clamp(match.persona.pace * (0.55 + rand() * 1.1) - (strong ? 1 : 0), 1.6, 24) * 10) / 10;
  if (rand() < 0.22 - 0.15 * s) return { entityName: null, tier: 0, total: 0, elapsed };
  const weights: [number, number][] = [
    [10, (1 - s) * 3],
    [15, (1 - s) * 2 + 0.5],
    [35, 2],
    [65, 0.6 + 2 * s],
    [85, 0.2 + 1.6 * s],
    [100, 0.05 + 0.7 * s],
  ];
  const totalW = weights.reduce((acc, w) => acc + w[1], 0);
  let roll = rand() * totalW;
  let tier = 35;
  for (const [t, w] of weights) {
    roll -= w;
    if (roll <= 0) {
      tier = t;
      break;
    }
  }
  let pool: Entity[] = prompt.entities.filter((x) => x.pts === tier);
  if (!pool.length) pool = prompt.entities.filter((x) => x.pts === 35);
  if (!pool.length) pool = prompt.entities;
  const ent = pool[Math.floor(rand() * pool.length)];
  return { entityName: ent.name, tier: ent.pts, total: scoreRound(ent.pts, elapsed).total, elapsed };
}

/* ---------- Simulated ghost league ---------- */

export type BoardTab = "daily" | "weekly" | "alltime";

export interface BoardRow {
  rank: number;
  handle: string;
  faction: Faction;
  mmr: number;
  value: number;
  isPlayer: boolean;
}

const LEAGUE: [string, Faction][] = [
  ...GHOSTS.map((g): [string, Faction] => [g.handle, g.faction]),
  ["@dwinelle_minotaur", "Southside"],
  ["@moffitt_4th_floor", "Southside"],
  ["@durant_food_court", "Southside"],
  ["@unit2_elevator", "Southside"],
  ["@sproul_flyer_dodger", "Southside"],
  ["@telegraph_tie_dye", "Southside"],
  ["@peoples_park_archivist", "Southside"],
  ["@channing_bowditch", "Southside"],
  ["@euclid_espresso", "Northside"],
  ["@cory_hall_basement", "Northside"],
  ["@hearst_mining_ghost", "Northside"],
  ["@foothill_stairmaster", "Northside"],
  ["@gourmet_ghetto_gary", "Northside"],
  ["@live_oak_picnic", "Northside"],
  ["@vine_st_original", "Northside"],
  ["@college_ave_stroller", "Elmwood"],
  ["@rialto_matinee", "Elmwood"],
  ["@ashby_flea_finder", "Elmwood"],
  ["@claremont_canyon_fog", "Elmwood"],
  ["@russell_st_porch", "Elmwood"],
  ["@willard_pool_laps", "Elmwood"],
  ["@shattuck_square_busker", "Downtown"],
  ["@bart_plaza_chess", "Downtown"],
  ["@51b_back_door", "Downtown"],
  ["@addison_arts_usher", "Downtown"],
  ["@berkeley_high_jazz", "Downtown"],
  ["@center_st_lunch_line", "Downtown"],
  ["@kittredge_stacks", "Downtown"],
  ["@big_c_painter", "Hills"],
  ["@grizzly_peak_turnout", "Hills"],
  ["@indian_rock_sunset", "Hills"],
  ["@path_wanderer_22", "Hills"],
  ["@lake_anza_floatie", "Hills"],
  ["@panoramic_hill_legs", "Hills"],
  ["@steam_train_conductor", "Hills"],
  ["@codornices_slide", "Hills"],
];

function weekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000;
  return new Date(monday).toISOString().slice(0, 10);
}

export interface BoardPlayer {
  handle: string;
  faction: Faction;
  mmr: number;
  dailyScore: number | null;
  weeklyLp: number;
}

/** A deterministic simulated league (no server): same ghosts for everyone on a given day. */
export function buildBoard(tab: BoardTab, faction: Faction | "All", player: BoardPlayer, dateKey: string): BoardRow[] {
  const rows: Omit<BoardRow, "rank">[] = LEAGUE.map(([handle, f]) => {
    const base = mulberry32(hashString(`mmr:${handle}`));
    const mmr = Math.round(560 + base() ** 1.7 * 2050);
    const day = mulberry32(hashString(`day:${handle}:${dateKey}`));
    const week = mulberry32(hashString(`week:${handle}:${weekKey(dateKey)}`));
    const daily = Math.round(clamp(110 + (mmr - 500) * 0.17 + (day() - 0.5) * 170, 40, 760));
    const weekly = Math.round(20 + week() * 190 + (mmr > 1800 ? 25 : 0));
    const value = tab === "daily" ? daily : tab === "weekly" ? weekly : mmr;
    return { handle, faction: f, mmr, value, isPlayer: false };
  });
  const playerValue = tab === "daily" ? player.dailyScore : tab === "weekly" ? player.weeklyLp : player.mmr;
  if (playerValue !== null) {
    rows.push({ handle: player.handle, faction: player.faction, mmr: player.mmr, value: playerValue, isPlayer: true });
  }
  return rows
    .filter((r) => faction === "All" || r.faction === faction)
    .sort((a, b) => b.value - a.value || a.handle.localeCompare(b.handle))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export function weeklyLpFrom(log: { date: string; delta: number }[], dateKey: string): number {
  const wk = weekKey(dateKey);
  return log.filter((l) => weekKey(l.date) === wk).reduce((acc, l) => acc + l.delta, 0);
}

/* ---------- Badges ---------- */

export interface Badge {
  id: string;
  name: string;
  emoji: string;
  how: string;
}

export const BADGES: Badge[] = [
  { id: "first-ascent", name: "First Ascent", emoji: "🥾", how: "Finish a Daily Climb." },
  { id: "carillon", name: "Noon Carillon", emoji: "🔔", how: "Land a One in a Berkrillion." },
  { id: "express", name: "Express 51B", emoji: "🚌", how: "Lock a valid answer in 3 seconds or less." },
  { id: "above-fog", name: "Above the Fog", emoji: "🌁", how: "Climb past Grizzly Peak (1,754 ft) in one run." },
  { id: "clean-sheet", name: "Clean Sheet", emoji: "🧾", how: "Finish a run with no Out of Bounds." },
  { id: "berkeley-time", name: "Berkeley Time", emoji: "⏰", how: "Keep a 7-day Daily Climb streak." },
  { id: "promoted", name: "Promoted", emoji: "📈", how: "Climb into a new ranked division." },
  { id: "ghostbuster", name: "Ghostbuster", emoji: "👻", how: "Beat a ghost rival in the Ranked Gauntlet." },
  { id: "last-bear", name: "Last Bear Standing", emoji: "🐻", how: "Win a game of Bear Trap." },
];
