/**
 * "Did you mean…?" suggestions for near-miss answers.
 *
 * Each answer phrase (name or alias) of a prompt is a BM25 document made of character trigrams, taken per
 * word so word order doesn't matter. BM25 ranks the candidates, and an IDF-weighted F2 score then decides
 * confidence. F2 rewards covering most of the answer, tolerates extra words the player added, and gives
 * little weight to grams shared by many answers ("hall", "library"). A suggestion is only made when the
 * best answer is confident AND clearly ahead of the runner-up. Numbers must match exactly.
 */
import type { Entity, Prompt } from "@/data/schema";
import { levenshtein, normalizeTokens } from "./resolver";

export interface Suggestion {
  entity: Entity;
  /** 0–1: how sure we are the player meant this answer. */
  confidence: number;
}

const K1 = 1.2;
const B = 0.75;
const MIN_CONFIDENCE = 0.5;
const MIN_LEAD = 0.15;
/** Share of what the player typed (IDF-weighted) that must belong to the answer. */
const MIN_PRECISION = 0.55;
/** Words players tack on that say nothing about which answer they mean. */
const FILLER = new Set(["the", "a", "at", "in", "on", "of", "berkeley", "cal", "uc", "ucb", "place", "spot", "restaurant", "shop"]);
const MIN_INPUT_CHARS = 3;
const CANDIDATES = 5;

interface Doc {
  entity: Entity;
  tokens: string[];
  tf: Map<string, number>;
  len: number;
  numbers: string;
}

interface Index {
  docs: Doc[];
  /** Gram → positions in `docs` of the phrases that contain it, so a guess only visits phrases it shares a gram with. */
  postings: Map<string, number[]>;
  idf: (gram: string) => number;
  /** How many different answers (not phrases) contain the gram. */
  answersWith: (gram: string) => number;
  /**
   * A gram is "distinctive" when at most this many answers share it: 1 in small pools, ~1% of the answers in
   * big ones (a 500-answer pool has near-twins like "Cheese 'n Stuff" next to Cheese Board Pizza).
   */
  distinctiveMax: number;
  avgLen: number;
}

function gramsOf(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    const padded = `^${t}$`;
    for (let i = 0; i + 3 <= padded.length; i++) out.push(padded.slice(i, i + 3));
  }
  return out;
}

/** Tokens that contain digits, order-free: "cs 61a" → "61a". */
const numbersOf = (tokens: string[]): string => tokens.filter((t) => /\d/.test(t)).sort().join(" ");

function countGrams(grams: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const g of grams) tf.set(g, (tf.get(g) ?? 0) + 1);
  return tf;
}

const cache = new WeakMap<Prompt, Index>();

function indexFor(prompt: Prompt): Index {
  const hit = cache.get(prompt);
  if (hit) return hit;
  const docs: Doc[] = [];
  for (const entity of prompt.entities) {
    const nameTokens = new Set(normalizeTokens(entity.name));
    for (const phrase of [entity.name, ...entity.aliases]) {
      const tokens = normalizeTokens(phrase);
      // An alias that's just part of the name ("gonzalez", "alpha kappa") is for exact matches only;
      // as a suggestion target it would pull in everyone else who shares those words.
      const partOfName = tokens.length < nameTokens.size && tokens.every((t) => nameTokens.has(t));
      if (phrase !== entity.name && partOfName) continue;
      if (!tokens.length) continue;
      const grams = gramsOf(tokens);
      docs.push({ entity, tokens, tf: countGrams(grams), len: grams.length, numbers: numbersOf(tokens) });
    }
  }
  // Document frequency counts answers, so an answer's own aliases don't make its grams look common.
  const owners = new Map<string, Set<Entity>>();
  for (const d of docs) for (const g of d.tf.keys()) (owners.get(g) ?? owners.set(g, new Set()).get(g)!).add(d.entity);
  const n = prompt.entities.length;
  const answersWith = (g: string) => owners.get(g)?.size ?? 0;
  // Grams no answer has (extra words the player typed) weigh the same as a gram unique to one answer.
  const idf = (g: string) => {
    const f = Math.max(1, answersWith(g));
    return Math.log(1 + (n - f + 0.5) / (f + 0.5));
  };
  const avgLen = docs.reduce((acc, d) => acc + d.len, 0) / Math.max(1, docs.length);
  const distinctiveMax = Math.max(1, Math.floor(n * 0.01));
  const postings = new Map<string, number[]>();
  docs.forEach((d, i) => {
    for (const g of d.tf.keys()) (postings.get(g) ?? postings.set(g, []).get(g)!).push(i);
  });
  const index = { docs, postings, idf, answersWith, distinctiveMax, avgLen };
  cache.set(prompt, index);
  return index;
}

function bm25(index: Index, query: Map<string, number>, doc: Doc): number {
  let score = 0;
  for (const g of query.keys()) {
    const tf = doc.tf.get(g);
    if (!tf) continue;
    score += index.idf(g) * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.len) / index.avgLen)));
  }
  return score;
}

/** IDF-weighted F2: recall (how much of the answer the player typed) counts four times precision. */
function confidence(index: Index, query: Map<string, number>, doc: Doc): number {
  let shared = 0;
  let q = 0;
  let d = 0;
  let distinctive = false;
  for (const g of query.keys()) {
    const w = index.idf(g);
    q += w;
    if (!doc.tf.has(g)) continue;
    shared += w;
    if (index.answersWith(g) <= index.distinctiveMax) distinctive = true;
  }
  for (const g of doc.tf.keys()) d += index.idf(g);
  // The player must have typed something only this answer has, not just a shared word like "library".
  if (!distinctive || !shared || !q || !d) return 0;
  const precision = shared / q;
  const recall = shared / d;
  if (precision < MIN_PRECISION) return 0;
  return (5 * precision * recall) / (4 * precision + recall);
}

/** Typed word q stands for answer word d: same word, a prefix ("lib"), or a close typo ("bored"). */
function sameWord(q: string, d: string): boolean {
  if (q === d) return true;
  if (q.length >= 3 && d.startsWith(q)) return true;
  const allowed = Math.min(q.length, d.length) >= 5 ? 2 : Math.min(q.length, d.length) >= 4 ? 1 : 0;
  return allowed > 0 && Math.abs(q.length - d.length) <= allowed && levenshtein(q, d) <= allowed;
}

/**
 * Every word of the answer must be accounted for by something typed ("tony gonzalez" is not
 * "joseph gonzalez"). Long answers (4+ words) may have one word left out ("hearst mining bldg").
 */
function covers(typed: WordMatcher, doc: Doc): boolean {
  // A one-word answer ("big", "sliver") only counts when that word is all that was typed.
  if (doc.tokens.length === 1 && !typed.isAll(doc.tokens[0])) return false;
  const words = doc.tokens.filter((d) => !FILLER.has(d));
  const missing = words.filter((d) => !typed.has(d)).length;
  return missing <= (words.length >= 4 ? 1 : 0);
}

/** Whether an answer word was typed, by any typed word (`has`) or by every one of them (`isAll`). */
interface WordMatcher {
  has: (answerWord: string) => boolean;
  isAll: (answerWord: string) => boolean;
}

/**
 * Remembers each answer word's verdict for one guess. Big lists repeat the same words thousands of times
 * ("introduction", "engineering" across 11,000 classes), and the typo comparison is the slow part.
 */
function wordMatcher(typed: string[]): WordMatcher {
  const memo = (test: (d: string) => boolean) => {
    const seen = new Map<string, boolean>();
    return (d: string) => {
      let v = seen.get(d);
      if (v === undefined) seen.set(d, (v = test(d)));
      return v;
    };
  };
  return { has: memo((d) => typed.some((q) => sameWord(q, d))), isAll: memo((d) => typed.every((q) => sameWord(q, d))) };
}

/** Best-guess answer for a miss, or null when nothing is clearly meant. */
export function suggest(prompt: Prompt, raw: string): Suggestion | null {
  const all = normalizeTokens(raw);
  const meaningful = all.filter((t) => !FILLER.has(t));
  const tokens = meaningful.length ? meaningful : all;
  if (tokens.join("").length < MIN_INPUT_CHARS) return null;
  const index = indexFor(prompt);
  const query = countGrams(gramsOf(tokens));
  const numbers = numbersOf(tokens);

  // Only a phrase sharing a gram with the guess can rank above 0. Visit just those, in list order (ties keep it).
  const shared = new Set<number>();
  for (const g of query.keys()) for (const i of index.postings.get(g) ?? []) shared.add(i);
  const typed = wordMatcher(tokens);

  const bestByEntity = new Map<Entity, { rank: number; conf: number }>();
  for (const i of [...shared].sort((a, b) => a - b)) {
    const doc = index.docs[i];
    if (doc.numbers !== numbers || !covers(typed, doc)) continue;
    const rank = bm25(index, query, doc);
    if (rank <= 0) continue;
    const conf = confidence(index, query, doc);
    const cur = bestByEntity.get(doc.entity);
    if (!cur || conf > cur.conf) bestByEntity.set(doc.entity, { rank: Math.max(rank, cur?.rank ?? 0), conf });
  }

  const top = [...bestByEntity.entries()]
    .sort((a, b) => b[1].rank - a[1].rank)
    .slice(0, CANDIDATES)
    .sort((a, b) => b[1].conf - a[1].conf);
  if (!top.length) return null;
  const [entity, best] = top[0];
  const runnerUp = top[1]?.[1].conf ?? 0;
  if (best.conf < MIN_CONFIDENCE || best.conf - runnerUp < MIN_LEAD) return null;
  return { entity, confidence: Math.round(best.conf * 100) / 100 };
}
