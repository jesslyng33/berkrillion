import type { Entity, Prompt } from "@/data/schema";
import { hashString, mulberry32, shuffle } from "@/lib/random";
import { canonicalCourseSubjects } from "./courseSubjects";

/* ---------- Tiers ---------- */

export interface TierInfo {
  pts: number;
  label: string;
  emoji: string;
  /** CSS color for the stamp. */
  color: string;
  ink: string;
}

export const TIER_LIST: TierInfo[] = [
  { pts: 0, label: "Out of Bounds", emoji: "❌", color: "var(--tier-0, #D9381E)", ink: "#FFFFFF" },
  { pts: 10, label: "Highschooler", emoji: "🎒", color: "var(--tier-10, #64748B)", ink: "#FFFFFF" },
  { pts: 15, label: "Freshman", emoji: "🐣", color: "var(--tier-15, #B45309)", ink: "#FFFFFF" },
  { pts: 30, label: "Sophomore", emoji: "📚", color: "var(--tier-30, #003262)", ink: "#FFFFFF" },
  { pts: 60, label: "Junior", emoji: "☕", color: "var(--tier-60, #2E6F40)", ink: "#FFFFFF" },
  { pts: 85, label: "Senior", emoji: "🎓", color: "var(--tier-85, #5B3A8C)", ink: "#FFFFFF" },
  { pts: 100, label: "1 in a Berkrillion", emoji: "✨", color: "var(--tier-100, #FDB515)", ink: "#18181B" },
];

/** Saved games from before the tier change used 35 and 65. */
const LEGACY_TIER: Record<number, number> = { 35: 30, 65: 60 };

export function tierInfo(pts: number): TierInfo {
  const p = LEGACY_TIER[pts] ?? pts;
  return TIER_LIST.find((t) => t.pts === p) ?? TIER_LIST[0];
}

/** Snarky Berkeley-flavored lines for a wrong guess, in place of a flat "try again". */
export const WRONG_LINES: string[] = [
  "You probably think Sproul Plaza is just a big sidewalk.",
  "Never made it past the first switchback on Fire Trail.",
  "You call the Campanile \"that clock thing.\"",
  "Still says \"the UC Berkeley bookstore.\"",
  "You've never once beaten the bus uphill.",
  "Thinks Northside and Southside are the same place.",
  "You get your Berkeley trivia from a parking app.",
  "Never waited in the Cheese Board line past 11am.",
  "You think Golden Bear Cafe is a Starbucks.",
  "Still hasn't found the Wheeler steps shortcut.",
];

/** Deterministic pick so the same wrong result always shows the same line. */
export function wrongLineFor(key: string): string {
  return WRONG_LINES[hashString(key) % WRONG_LINES.length];
}

/** Short in-round taunts for a guess that's not on the list at all (not a near-miss). */
export const MISS_TAUNTS: string[] = [
  "New around here?",
  "Are you a freshman?",
  "Not even Highschooler material.",
  "The tower didn't feel that one.",
  "Still stuck at BART Plaza.",
  "You sure you go here?",
  "That's not a Berkeley thing.",
  "Southside who?",
];

export function missTauntFor(key: string): string {
  return MISS_TAUNTS[hashString(key) % MISS_TAUNTS.length];
}

/* ---------- Scoring ---------- */

export const ROUND_SECONDS = 25;
/** Height of the climb in game feet (the real Campanile is 307 ft; the game stretches it for more room to climb). */
export const TOWER_FT = 407;
/** Feet up the climb per point. 0.8 → the top takes about 509 points (of 700 possible). */
export const FEET_PER_POINT = 0.8;

export interface RoundResult {
  promptId: string;
  answer: string;
  /** Canonical entity name when valid. */
  entityName: string | null;
  note: string | null;
  /** Rarity tier: 0, 10, 15, 30, 60, 85 or 100. */
  tier: number;
  /** Points banked: equal to the tier (answer speed does not affect score). */
  total: number;
  elapsed: number;
  timedOut: boolean;
  viaArbiter: boolean;
  ghost?: GhostRound;
  /** How many other players gave this same answer that day (from /api/judge). Null/absent when unknown. */
  others?: number | null;
}

export interface GhostRound {
  entityName: string | null;
  tier: number;
  total: number;
  elapsed: number;
}

/** Feet climbed for a score, capped at the top of the tower. */
export const feetFor = (pts: number): number => Math.min(TOWER_FT, Math.round(pts * FEET_PER_POINT));

/**
 * Title-case a player-typed guess so "dumplings family" reads like the rest of the results.
 * Mixed-case names (the answer list, Google, Wikidata) stay as written.
 */
export function prettyName(raw: string): string {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return s;
  let hasLetter = false;
  for (const c of s) {
    if (/\p{L}/u.test(c)) {
      hasLetter = true;
      if (c !== c.toLowerCase()) return s;
    }
  }
  if (!hasLetter) return s;
  return s.replace(/(^|[\s/&+\-–—(])(\p{L})/gu, (_, a: string, c: string) => a + c.toUpperCase());
}

/* ---------- Normalization ---------- */

const TOKEN_CANON: Record<string, string> = {
  ave: "avenue",
  av: "avenue",
  st: "street",
  blvd: "boulevard",
  rd: "road",
  dr: "drive",
  ln: "lane",
  mt: "mount",
  bldg: "building",
  theatre: "theater",
  caffe: "cafe",
  ctr: "center",
  centre: "center",
  jr: "junior",
  doughnuts: "donuts",
  doughnut: "donut",
};

/** Berkeley shorthand expanded token-by-token before matching. */
const ACRONYMS: Record<string, string> = {
  rsf: "recreational sports facility",
  mlk: "martin luther king junior",
  vlsb: "valley life sciences building",
  ihouse: "international house",
  cheeseboard: "cheese board",
  bampfa: "berkeley art museum and pacific film archive",
  pfa: "pacific film archive",
  lhs: "lawrence hall of science",
  lbl: "lawrence berkeley national laboratory",
  lbnl: "lawrence berkeley national laboratory",
  bsc: "berkeley student cooperative",
  cz: "casa zimbabwe",
  fsm: "free speech movement",
  ccr: "creedence clearwater revival",
  hmmb: "hearst memorial mining building",
  gbc: "golden bear cafe",
  ckc: "clark kerr campus",
  eal: "east asian library",
  twlf: "third world liberation front",
};

const GENERIC_TAIL = new Set([
  "hall", "library", "park", "cafe", "coffee", "restaurant", "bakery", "avenue", "street", "way",
  "path", "books", "bookstore", "music", "records", "theater", "house", "building", "road",
  "boulevard", "station", "company", "kitchen", "taqueria", "pizza", "bar", "pub",
]);

const LEADING_NOISE = new Set(["the", "uc", "cal", "berkeley", "ucb"]);

export function normalizeTokens(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/\bi[\s-]house\b/g, "ihouse")
    .replace(/['’‘`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!cleaned) return [];
  const tokens = cleaned.split(" ").map((t) => TOKEN_CANON[t] ?? t);
  if (tokens.length > 1 && tokens[0] === "the") tokens.shift();
  return tokens;
}

const keyOf = (tokens: string[]): string => tokens.join("");

/** Every spaceless key a phrase can be known by: full, minus generic tail, minus leading noise. */
function variants(tokens: string[]): string[] {
  const out = new Set<string>();
  const add = (t: string[]) => {
    if (t.length && keyOf(t).length >= 1) out.add(keyOf(t));
  };
  add(tokens);
  const noTail = tokens.length > 1 && GENERIC_TAIL.has(tokens[tokens.length - 1]) ? tokens.slice(0, -1) : tokens;
  add(noTail);
  let lead = tokens;
  while (lead.length > 1 && LEADING_NOISE.has(lead[0])) lead = lead.slice(1);
  add(lead);
  const both = lead.length > 1 && GENERIC_TAIL.has(lead[lead.length - 1]) ? lead.slice(0, -1) : lead;
  add(both);
  return [...out];
}

/** Every key the matcher already accepts for a phrase (name or alias), with no help from aliases. */
export function phraseKeys(phrase: string): string[] {
  const tokens = normalizeTokens(phrase);
  return tokens.length ? [...new Set([...variants(tokens), ...variants(canonicalCourseSubjects(tokens))])] : [];
}

/** Keys to try for a guess, most literal first; course-subject forms last so they never shadow a direct hit. */
function inputKeys(raw: string): string[] {
  const tokens = normalizeTokens(raw);
  if (!tokens.length) return [];
  const out = new Set(variants(tokens));
  const expanded = tokens.flatMap((t) => (ACRONYMS[t] ? ACRONYMS[t].split(" ") : [t]));
  if (expanded.length !== tokens.length) variants(expanded).forEach((k) => out.add(k));
  variants(canonicalCourseSubjects(tokens)).forEach((k) => out.add(k));
  return [...out];
}

/* ---------- Fuzzy metrics ---------- */

/** Levenshtein distance with adjacent transpositions counted as one edit ("tpo dog"). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array<boolean>(a.length).fill(false);
  const bm = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - window);
    const hi = Math.min(b.length - 1, i + window);
    for (let j = lo; j <= hi; j++) {
      if (!bm[j] && a[i] === b[j]) {
        am[i] = bm[j] = true;
        matches++;
        break;
      }
    }
  }
  if (!matches) return 0;
  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/* ---------- Local graph ---------- */

interface PromptIndex {
  /** The meaningful words of the phrase each key came from, for the per-word typo check. */
  words: Map<string, string[]>;
  exact: Map<string, Entity>;
  keys: [string, Entity][];
}

const indexCache = new WeakMap<Prompt, PromptIndex>();

function indexFor(prompt: Prompt): PromptIndex {
  const hit = indexCache.get(prompt);
  if (hit) return hit;
  const exact = new Map<string, Entity>();
  const words = new Map<string, string[]>();
  const secondary: [string, Entity, string[]][] = [];
  const courseForms: [string, Entity, string[]][] = [];
  for (const ent of prompt.entities) {
    for (const phrase of [ent.name, ...ent.aliases]) {
      const tokens = normalizeTokens(phrase);
      if (!tokens.length) continue;
      const full = keyOf(tokens);
      if (!exact.has(full)) {
        exact.set(full, ent);
        words.set(full, meaningfulWords(tokens));
      }
      for (const v of variants(tokens)) if (v !== full) secondary.push([v, ent, meaningfulWords(tokens)]);
      // Course subjects by their catalog code ("computer science 61a" → compsci 61a): extra keys, never overriding.
      const course = canonicalCourseSubjects(tokens);
      if (keyOf(course) !== full) for (const v of variants(course)) courseForms.push([v, ent, meaningfulWords(course)]);
    }
  }
  // Shortened forms never override somebody's full name or alias; course-subject forms fill in last.
  for (const [k, ent, w] of [...secondary, ...courseForms]) {
    if (exact.has(k)) continue;
    exact.set(k, ent);
    words.set(k, w);
  }
  const idx = { exact, words, keys: [...exact.entries()] };
  indexCache.set(prompt, idx);
  return idx;
}

export interface LocalMatch {
  entity: Entity;
  via: "exact" | "fuzzy";
}

const hasDigit = (s: string) => /\d/.test(s);

const FILLER_WORDS = new Set(["and", "of", "the", "at", "a", "an", "in", "on", "for", "to", ...LEADING_NOISE]);
const meaningfulWords = (tokens: string[]): string[] => tokens.filter((t) => !FILLER_WORDS.has(t) && !GENERIC_TAIL.has(t));

/**
 * Multi-word names must be close word by word, not just overall: otherwise a shared first name lets a different
 * person through ("Michael Ball" → Michael Mann, "Media Studies" → Medieval Studies). Each word may carry one typo,
 * two for words of 7+ letters. Single-word names are left to the whole-key check.
 */
export function wordsClose(typed: string[], answer: string[]): boolean {
  if (typed.length < 2 || answer.length < 2) return true;
  if (typed.length !== answer.length) return false;
  return typed.every((t, i) => levenshtein(t, answer[i]) <= (Math.max(t.length, answer[i].length) >= 7 ? 2 : 1));
}

const SINGLE_SLIP = 1;

/** Whether b is a and one slip apart: one letter added, dropped, wrong, or two neighbours swapped. Linear time. */
export function oneSlip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Stage 1: instant local resolution. Exact key first, then guarded fuzzy. */
export function matchLocal(prompt: Prompt, raw: string): LocalMatch | null {
  const idx = indexFor(prompt);
  const keys = inputKeys(raw);
  for (const k of keys) {
    const ent = idx.exact.get(k);
    if (ent) return { entity: ent, via: "exact" };
  }
  let best: { entity: Entity; edits: number; score: number } | null = null;
  const typedWords = meaningfulWords(normalizeTokens(raw));
  for (const k of keys) {
    // Course numbers, bus lines and the like must match exactly: "61A" is not "61B".
    if (k.length < 5 || hasDigit(k)) continue;
    // Owner: lenient on long answers. 5–7 letters: 1 typo · 8–13: 3 · 14+: 4.
    const maxEdits = k.length >= 14 ? 4 : k.length >= 8 ? 3 : 1;
    // More typos need a looser similarity floor, or the extra edits could never pass it.
    const minSimilarity = k.length >= 8 ? 0.85 : 0.9;
    for (const [cand, ent] of idx.keys) {
      if (hasDigit(cand) || Math.abs(cand.length - k.length) > maxEdits) continue;
      const jw = jaroWinkler(k, cand);
      // One slip (a letter added, dropped, swapped or wrong) is always a typo, even at the very start, where
      // Jaro-Winkler punishes it hardest ("asam chapman", "jo igber"). The per-word check still guards it.
      const edits = oneSlip(k, cand) ? SINGLE_SLIP : jw >= minSimilarity ? levenshtein(k, cand) : Infinity;
      if (edits > maxEdits) continue;
      if (!wordsClose(typedWords, idx.words.get(cand) ?? [])) continue;
      if (!best || edits < best.edits || (edits === best.edits && jw > best.score)) best = { entity: ent, edits, score: jw };
    }
  }
  return best ? { entity: best.entity, via: "fuzzy" } : (shortAliasTypo(idx, keys) ?? null);
}

/**
 * Short nicknames and acronyms ("pike", "vlsb", "moff") are too short for the general typo rule, so a stricter
 * one: a 4-letter guess may be one edit (a swap, a wrong letter, one extra or missing letter) from a 3–5 letter
 * name or alias, and only when exactly one answer is that close. Like every fuzzy result it is only a "Did you
 * mean?" in play (judgeGuess); scoring paths accept exact matches only.
 * Three-letter guesses stay exact: too many acronyms sit one letter apart ("dg", "adp", "ckc").
 */
function shortAliasTypo(idx: PromptIndex, keys: string[]): LocalMatch | null {
  const hits = new Set<Entity>();
  for (const k of keys) {
    if (k.length !== 4 || hasDigit(k)) continue;
    for (const [cand, ent] of idx.keys) {
      if (cand.length < 3 || cand.length > 5 || hasDigit(cand)) continue;
      if (levenshtein(k, cand) <= 1) hits.add(ent);
    }
  }
  return hits.size === 1 ? { entity: [...hits][0], via: "fuzzy" } : null;
}

/* ---------- Crowd distribution ---------- */

export interface CrowdBar {
  name: string;
  pct: number;
  gem: boolean;
}

/** The three answers everybody types, against two hidden 100-pointers. Deterministic per prompt. */
export function crowdFor(prompt: Prompt): CrowdBar[] {
  const rand = mulberry32(hashString(`crowd:${prompt.id}`));
  const common = prompt.entities
    .map((ent, i) => ({ ent, i }))
    .sort((a, b) => a.ent.pts - b.ent.pts || a.i - b.i)
    .slice(0, 3)
    .map((x) => x.ent);
  const ranges: [number, number][] = [
    [27, 41],
    [13, 22],
    [6, 11],
  ];
  const bars: CrowdBar[] = common.map((ent, i) => ({
    name: ent.name,
    pct: Math.round((ranges[i][0] + rand() * (ranges[i][1] - ranges[i][0])) * 10) / 10,
    gem: false,
  }));
  const gems = shuffle(
    prompt.entities.filter((x) => x.pts === 100),
    rand,
  ).slice(0, 2);
  for (const g of gems) bars.push({ name: g.name, pct: Math.round((0.1 + rand() * 0.5) * 10) / 10, gem: true });
  return bars;
}

export function missedGem(prompt: Prompt, exclude: string | null): Entity | null {
  const gems = prompt.entities.filter((x) => x.pts === 100 && x.name !== exclude);
  if (!gems.length) return null;
  return gems[hashString(`gem:${prompt.id}`) % gems.length];
}
