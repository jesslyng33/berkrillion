import { hashString, mulberry32 } from "@/lib/random";
import { standingFrom, type Standing } from "./percentile";

/**
 * The spread of scores on a day, for the "where you stand" chart and percentile.
 * Until a day has MIN_REAL real players, the board is filled out with simulated, normally distributed
 * scores (the same for everyone on that date), and the chart says so.
 */

/** Real players needed before simulated ones are dropped. */
export const MIN_REAL = 40;
const SIM_COUNT = 250;
const SIM_MEAN = 280;
const SIM_SD = 70;
const MAX_SCORE = 700;
/** Points per histogram bar. */
export const BIN_PTS = 25;

export function simulatedScores(date: string): number[] {
  const rand = mulberry32(hashString(`sim:${date}`));
  return Array.from({ length: SIM_COUNT }, () => {
    // Box–Muller: two uniforms → one standard normal.
    const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const v = Math.round((SIM_MEAN + z * SIM_SD) / 5) * 5;
    return Math.min(MAX_SCORE, Math.max(0, v));
  });
}

export interface Board {
  scores: number[];
  /** Real players in it. */
  real: number;
  simulated: boolean;
}

export function boardFor(date: string, realScores: readonly number[]): Board {
  const real = [...realScores];
  if (real.length >= MIN_REAL) return { scores: real, real: real.length, simulated: false };
  return { scores: [...real, ...simulatedScores(date)], real: real.length, simulated: true };
}

/** includesYou: whether `score` is already one of `scores` (a saved ranked climb) or compared as if added (a replay). */
export function standingIn(scores: readonly number[], score: number, includesYou: boolean): Standing | null {
  let below = 0;
  let equal = 0;
  for (const s of scores) {
    if (s < score) below++;
    else if (s === score) equal++;
  }
  return standingFrom({ below, equal, total: scores.length, includesYou: includesYou && equal > 0 });
}

export interface Bin {
  from: number;
  to: number;
  count: number;
  /** The bar your score falls in. */
  mine: boolean;
}

export function histogram(scores: readonly number[], yours: number, binPts = BIN_PTS): { bins: Bin[]; max: number } {
  const top = Math.max(yours, ...scores, 0);
  const n = Math.floor(top / binPts) + 1;
  const counts = new Array<number>(n).fill(0);
  for (const s of scores) counts[Math.min(n - 1, Math.floor(Math.max(0, s) / binPts))]++;
  const mineAt = Math.floor(Math.max(0, yours) / binPts);
  const bins = counts.map((count, i) => ({ from: i * binPts, to: (i + 1) * binPts, count, mine: i === mineAt }));
  return { bins, max: Math.max(1, ...counts) };
}
