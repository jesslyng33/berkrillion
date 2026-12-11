/**
 * Turns signals into tiers.
 * 1. Each signal becomes a percentile among candidates that have it (missing/0 → 0), so signals with very
 *    different scales (pageviews vs document counts vs exits) can be mixed by weight.
 * 2. The top `corePool` candidates are spread over the owner's distribution; everything below the core,
 *    and anything with no signal at all, is Deep Cut. Too Clever and One in a Krillion are never assigned here.
 */
import type { Candidate, Scored, SignalName } from "./types";

export type AutoTier = "Plankton" | "Schooler" | "Rare" | "Deep Cut";

/**
 * Share of a prompt's answers per tier, most common first. Owner's ranges: Plankton 15–25%, Schooler 25–35%,
 * Rare 15–25%, Deep Cut 5–15%; the only split inside every range that adds up to 100% is their maximums.
 * Deep Cuts are the smallest bucket: the further down the list, the harder an answer is to hit.
 */
export const CORE_DISTRIBUTION: [AutoTier, number][] = [
  ["Plankton", 0.25],
  ["Schooler", 0.35],
  ["Rare", 0.25],
  ["Deep Cut", 0.15],
];

const AUTO_RANK: Record<string, number> = { Plankton: 0, Schooler: 1, Rare: 2, "Deep Cut": 3 };

/**
 * Pure: reshape a whole answer list to the distribution. Items are ranked by their evidence (best first: a lower
 * `rank`, i.e. a more common current or pinned tier, then a higher `score`, then earlier `order`) and cut into the
 * owner's shares. Items whose tier isn't automatic (Too Clever, One in a Krillion, locked) are left out by the caller.
 */
export function rebalance(items: { tier: string; score: number; order: number }[]): AutoTier[] {
  const ranked = items
    .map((it, i) => ({ i, rank: AUTO_RANK[it.tier] ?? 3, score: it.score, order: it.order }))
    .sort((a, b) => a.rank - b.rank || b.score - a.score || a.order - b.order);
  const out: AutoTier[] = items.map(() => "Deep Cut");
  let start = 0;
  CORE_DISTRIBUTION.forEach(([tier, share], idx) => {
    const end = idx === CORE_DISTRIBUTION.length - 1 ? ranked.length : start + Math.round(ranked.length * share);
    for (let k = start; k < Math.min(end, ranked.length); k++) out[ranked[k].i] = tier;
    start = end;
  });
  return out;
}
export const DEFAULT_CORE_POOL = 60;

/** Pure: percentile (0–1] of each positive value among positive values; ties share their average rank. */
export function percentiles(values: number[]): number[] {
  const positive = values.map((v, i) => ({ v, i })).filter((x) => x.v > 0).sort((a, b) => a.v - b.v);
  const out = values.map(() => 0);
  let k = 0;
  while (k < positive.length) {
    let j = k;
    while (j + 1 < positive.length && positive[j + 1].v === positive[k].v) j++;
    const rank = (k + j) / 2 + 1;
    for (let m = k; m <= j; m++) out[positive[m].i] = rank / positive.length;
    k = j + 1;
  }
  return out;
}

/** Pure: weighted combination of per-signal percentiles. */
export function combine(cands: (Candidate & { signals: Partial<Record<SignalName, number>> })[], weights: Partial<Record<SignalName, number>>): Scored[] {
  const names = Object.keys(weights) as SignalName[];
  const totalW = names.reduce((s, n) => s + (weights[n] ?? 0), 0) || 1;
  const pct = Object.fromEntries(names.map((n) => [n, percentiles(cands.map((c) => c.signals[n] ?? 0))])) as Record<SignalName, number[]>;
  return cands.map((c, i) => ({
    ...c,
    score: Math.round((names.reduce((s, n) => s + (weights[n] ?? 0) * pct[n][i], 0) / totalW) * 1000) / 1000,
  }));
}

/** Pure: tier per candidate (same order as input). */
export function assignTiers(scored: Scored[], corePool = DEFAULT_CORE_POOL): AutoTier[] {
  const order = scored.map((s, i) => ({ s, i })).sort((a, b) => b.s.score - a.s.score || a.s.name.localeCompare(b.s.name));
  const withSignal = order.filter((x) => x.s.score > 0);
  const core = withSignal.slice(0, corePool);
  const tiers: AutoTier[] = scored.map(() => "Deep Cut");
  let start = 0;
  CORE_DISTRIBUTION.forEach(([tier, share], idx) => {
    const end = idx === CORE_DISTRIBUTION.length - 1 ? core.length : start + Math.round(core.length * share);
    for (let k = start; k < Math.min(end, core.length); k++) tiers[core[k].i] = tier;
    start = end;
  });
  // Plankton must be backed by at least two signals (when there are two): one inflated number alone,
  // such as bot traffic on a single Wikipedia page, can't make something an "obvious" answer.
  const signalKinds = Math.max(0, ...scored.map((s) => Object.keys(s.signals).length));
  const required = Math.min(2, signalKinds);
  scored.forEach((s, i) => {
    const backing = Object.values(s.signals).filter((v) => (v ?? 0) > 0).length;
    if (tiers[i] === "Plankton" && backing < required) tiers[i] = "Schooler";
  });
  return tiers;
}
