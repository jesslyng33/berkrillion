/**
 * Merges scored candidates into a prompt's existing answers.
 * - Frozen answers (locked, Too Clever, One in a Krillion) are never changed.
 * - Existing answers found by the sources get the new tier and their measured signals; their aliases,
 *   notes and links are kept, and the source's aliases are added.
 * - Existing answers the sources don't know about are kept as they are.
 * - New candidates are added.
 * Running it again on its own output changes nothing (idempotent).
 */
import { matchKeys, norm, uniq } from "./text";
import { rebalance, type AutoTier } from "./tier";
import type { Scored, StoredAnswer } from "./types";

const CURATED = new Set(["Too Clever", "One in a Krillion"]);
const isFrozen = (a: StoredAnswer) => a.locked === true || CURATED.has(a.tier);
const keysOf = (name: string, aliases: string[] = []) => uniq([name, ...aliases].flatMap(matchKeys));

export interface MergeReport {
  added: { name: string; tier: string; score: number }[];
  retiered: { name: string; from: string; to: string; score: number }[];
  frozen: string[];
  notInSources: string[];
}
export interface MergeOptions {
  /**
   * false: signals don't re-rank existing answers (only new answers are placed by them). The owner's whole-pool
   * distribution is still applied afterwards (rebalanceAnswers), keeping the curated order.
   */
  retier?: boolean;
  /**
   * With retier: an answer with no evidence at all (score 0, or no longer found by any source) becomes Deep Cut
   * instead of keeping its old tier. For pools where every real answer should show up in the signals (famous people).
   */
  demoteUnseen?: boolean;
}

/** A tier the spec pinned for this candidate (list item `tier`), if any. */
const pinnedTier = (c: Scored): string | undefined => (typeof c.attrs.tier === "string" && c.attrs.tier ? c.attrs.tier : undefined);

export function mergePrompt(existing: StoredAnswer[], scored: Scored[], tiers: AutoTier[], options: MergeOptions = {}): { answers: StoredAnswer[]; report: MergeReport } {
  const report: MergeReport = { added: [], retiered: [], frozen: [], notInSources: [] };
  const index = new Map<string, number>();
  existing.forEach((a, i) => keysOf(a.name, a.aliases).forEach((k) => index.has(k) || index.set(k, i)));

  // Several candidates can map to one existing answer (e.g. two OSM names for one café): keep the best.
  const matchedBest = new Map<number, number>();
  const fresh: number[] = [];
  scored.forEach((c, ci) => {
    const hit = keysOf(c.name, c.aliases).map((k) => index.get(k)).find((i) => i !== undefined);
    if (hit === undefined) fresh.push(ci);
    else if (!matchedBest.has(hit) || c.score > scored[matchedBest.get(hit)!].score) matchedBest.set(hit, ci);
  });

  const answers: StoredAnswer[] = existing.map((a, i) => {
    const ci = matchedBest.get(i);
    if (a.locked === true) {
      report.frozen.push(a.name);
      return ci === undefined ? a : { ...a, signals: scored[ci].signals };
    }
    // A tier pinned in the spec is a deliberate curated decision: it applies even to curated tiers.
    const pin = ci === undefined ? undefined : pinnedTier(scored[ci]);
    if (pin) {
      if (pin !== a.tier) report.retiered.push({ name: a.name, from: a.tier, to: pin, score: scored[ci!].score });
      return { ...a, tier: pin, signals: scored[ci!].signals };
    }
    if (isFrozen(a)) {
      report.frozen.push(a.name);
      return ci === undefined ? a : { ...a, signals: scored[ci].signals };
    }
    const demote = options.retier !== false && options.demoteUnseen === true;
    if (ci === undefined) {
      report.notInSources.push(a.name);
      if (!demote || a.tier === "Deep Cut") return a;
      report.retiered.push({ name: a.name, from: a.tier, to: "Deep Cut", score: 0 });
      return { ...a, tier: "Deep Cut" };
    }
    const c = scored[ci];
    // No evidence at all (score 0) is not a reason to demote a curated answer, unless the spec says so.
    const tier = options.retier !== false && c.score > 0 ? tiers[ci] : demote ? "Deep Cut" : a.tier;
    if (tier !== a.tier) report.retiered.push({ name: a.name, from: a.tier, to: tier, score: c.score });
    const aliases = uniq([...(a.aliases ?? []), ...(norm(c.name) !== norm(a.name) ? [c.name] : []), ...c.aliases]);
    return { ...a, tier, ...(aliases.length ? { aliases } : {}), signals: c.signals };
  });

  // New answers, most obvious first; skip candidates that collide with each other.
  const taken = new Set(answers.flatMap((a) => keysOf(a.name, a.aliases)));
  fresh
    .sort((x, y) => scored[y].score - scored[x].score || scored[x].name.localeCompare(scored[y].name))
    .forEach((ci) => {
      const c = scored[ci];
      if (keysOf(c.name, c.aliases).some((k) => taken.has(k))) return;
      keysOf(c.name, c.aliases).forEach((k) => taken.add(k));
      answers.push({
        name: c.name,
        tier: pinnedTier(c) ?? tiers[ci],
        ...(c.aliases.length ? { aliases: c.aliases } : {}),
        ...(c.sourceUrl ? { source: c.sourceUrl } : {}),
        signals: c.signals,
      });
      report.added.push({ name: c.name, tier: pinnedTier(c) ?? tiers[ci], score: c.score });
    });

  return { answers: dedupeAliases(answers), report };
}

/** Drop aliases that would point at two answers, or at another answer's own name. */
export function dedupeAliases(answers: StoredAnswer[]): StoredAnswer[] {
  const owner = new Map(answers.map((a) => [norm(a.name), a.name]));
  const count = new Map<string, number>();
  for (const a of answers) for (const al of new Set((a.aliases ?? []).map(norm))) if (al && al !== norm(a.name)) count.set(al, (count.get(al) ?? 0) + 1);
  return answers.map((a) => {
    const aliases = uniq(
      (a.aliases ?? []).filter((al) => {
        const n = norm(al);
        return n && n !== norm(a.name) && !(owner.has(n) && owner.get(n) !== a.name) && count.get(n) === 1;
      }),
    );
    const { aliases: _drop, ...rest } = a;
    return aliases.length ? { ...rest, aliases } : rest;
  });
}

/**
 * Reshape a prompt's answers to the owner's distribution (see tier.ts `rebalance`). Too Clever, One in a Krillion,
 * locked and pinned answers are untouched and don't count. This applies even with `retier: false`: the owner's
 * rule is that every prompt follows the distribution, and `retier` only decides whether signals re-rank answers. `scoreOf` breaks ties inside a tier (higher = more common);
 * otherwise the list order does. Idempotent. Returns a new array.
 */
export function rebalanceAnswers(
  answers: StoredAnswer[],
  scoreOf: (a: StoredAnswer) => number = () => 0,
  isPinned: (a: StoredAnswer) => boolean = () => false,
): StoredAnswer[] {
  const movable = answers.map((a, i) => ({ a, i })).filter(({ a }) => !isFrozen(a) && !isPinned(a));
  const tiers = rebalance(movable.map(({ a, i }) => ({ tier: a.tier, score: scoreOf(a), order: i })));
  const next = new Map(movable.map(({ i }, k) => [i, tiers[k]]));
  return answers.map((a, i) => (next.has(i) && next.get(i) !== a.tier ? { ...a, tier: next.get(i)! } : a));
}
