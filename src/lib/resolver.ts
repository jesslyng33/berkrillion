import type { Entity, Prompt } from "@/data/schema";
import { hashString, mulberry32, shuffle } from "./dailySeed";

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
  { pts: 0, label: "Out of Bounds", emoji: "❌", color: "#D9381E", ink: "#FFFFFF" },
  { pts: 10, label: "Plankton", emoji: "🦐", color: "#64748B", ink: "#FFFFFF" },
  { pts: 15, label: "Too Clever", emoji: "🤡", color: "#B45309", ink: "#FFFFFF" },
  { pts: 30, label: "Schooler", emoji: "🚲", color: "#003262", ink: "#FFFFFF" },
  { pts: 60, label: "Rare", emoji: "🌲", color: "#2E6F40", ink: "#FFFFFF" },
  { pts: 85, label: "Deep Cut", emoji: "🦉", color: "#5B3A8C", ink: "#FFFFFF" },
  { pts: 100, label: "One in a Krillion", emoji: "✨", color: "#FDB515", ink: "#18181B" },
];

/** Saved games from before the tier change used 35 and 65. */
const LEGACY_TIER: Record<number, number> = { 35: 30, 65: 60 };

export function tierInfo(pts: number): TierInfo {
  const p = LEGACY_TIER[pts] ?? pts;
  return TIER_LIST.find((t) => t.pts === p) ?? TIER_LIST[0];
}

/** Snap an arbitrary score (e.g. from the LLM arbiter) to a real tier. */
export function snapTier(pts: number): 30 | 60 | 85 | 100 {
  if (pts >= 93) return 100;
  if (pts >= 75) return 85;
  if (pts >= 50) return 60;
  return 30;
}

/* ---------- Scoring ---------- */

export const ROUND_SECONDS = 25;
export const READ_LOCK_SECONDS = 2.5;
export const FEET_PER_POINT = 3;

export interface SpeedBonus {
  mult: number;
  label: string;
}

export function speedBonus(elapsedSec: number): SpeedBonus {
  if (elapsedSec <= 3) return { mult: 1.35, label: "Express 51B" };
  if (elapsedSec <= 6) return { mult: 1.2, label: "Downhill on Hearst" };
  if (elapsedSec <= 12) return { mult: 1.1, label: "Sather Dash" };
  return { mult: 1, label: "Base Points" };
}

export interface RoundResult {
  promptId: string;
  answer: string;
  /** Canonical entity name when valid. */
  entityName: string | null;
  note: string | null;
  /** Rarity tier: 0, 10, 15, 30, 60, 85 or 100. */
  tier: number;
  mult: number;
  bonusLabel: string;
  /** Points actually banked: round(tier * mult). */
  total: number;
  elapsed: number;
  timedOut: boolean;
  viaArbiter: boolean;
  ghost?: GhostRound;
}

export interface GhostRound {
  entityName: string | null;
  tier: number;
  total: number;
  elapsed: number;
}

export function scoreRound(tier: number, elapsedSec: number): { mult: number; bonusLabel: string; total: number } {
  const b = speedBonus(elapsedSec);
  return { mult: b.mult, bonusLabel: b.label, total: Math.round(tier * b.mult) };
}

export const feetFor = (pts: number): number => pts * FEET_PER_POINT;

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

function inputKeys(raw: string): string[] {
  const tokens = normalizeTokens(raw);
  if (!tokens.length) return [];
  const out = new Set(variants(tokens));
  const expanded = tokens.flatMap((t) => (ACRONYMS[t] ? ACRONYMS[t].split(" ") : [t]));
  if (expanded.length !== tokens.length) variants(expanded).forEach((k) => out.add(k));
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
  exact: Map<string, Entity>;
  keys: [string, Entity][];
}

const indexCache = new WeakMap<Prompt, PromptIndex>();

function indexFor(prompt: Prompt): PromptIndex {
  const hit = indexCache.get(prompt);
  if (hit) return hit;
  const exact = new Map<string, Entity>();
  const secondary: [string, Entity][] = [];
  for (const ent of prompt.entities) {
    for (const phrase of [ent.name, ...ent.aliases]) {
      const tokens = normalizeTokens(phrase);
      if (!tokens.length) continue;
      const full = keyOf(tokens);
      if (!exact.has(full)) exact.set(full, ent);
      for (const v of variants(tokens)) if (v !== full) secondary.push([v, ent]);
    }
  }
  // Shortened forms never override somebody's full name or alias.
  for (const [k, ent] of secondary) if (!exact.has(k)) exact.set(k, ent);
  const idx = { exact, keys: [...exact.entries()] };
  indexCache.set(prompt, idx);
  return idx;
}

export interface LocalMatch {
  entity: Entity;
  via: "exact" | "fuzzy";
}

const hasDigit = (s: string) => /\d/.test(s);

/** Stage 1: instant local resolution. Exact key first, then guarded fuzzy. */
export function matchLocal(prompt: Prompt, raw: string): LocalMatch | null {
  const idx = indexFor(prompt);
  const keys = inputKeys(raw);
  for (const k of keys) {
    const ent = idx.exact.get(k);
    if (ent) return { entity: ent, via: "exact" };
  }
  let best: { entity: Entity; score: number } | null = null;
  for (const k of keys) {
    // Course numbers, bus lines and the like must match exactly: "61A" is not "61B".
    if (k.length < 5 || hasDigit(k)) continue;
    const maxEdits = k.length >= 14 ? 3 : k.length >= 8 ? 2 : 1;
    for (const [cand, ent] of idx.keys) {
      if (hasDigit(cand) || Math.abs(cand.length - k.length) > maxEdits) continue;
      const jw = jaroWinkler(k, cand);
      if (jw < 0.9) continue;
      if (levenshtein(k, cand) > maxEdits) continue;
      if (!best || jw > best.score) best = { entity: ent, score: jw };
    }
  }
  return best ? { entity: best.entity, via: "fuzzy" } : null;
}

/* ---------- Stage 2: optional arbiter ---------- */

export interface ArbiterVerdict {
  valid: boolean;
  canonicalName: string;
  points: number;
  note: string;
}

let arbiterAvailable: boolean | null = null;

export async function checkArbiter(): Promise<boolean> {
  if (arbiterAvailable !== null) return arbiterAvailable;
  try {
    const res = await fetch("/api/validate");
    const body = (await res.json()) as { available?: boolean };
    arbiterAvailable = Boolean(body.available);
  } catch {
    arbiterAvailable = false;
  }
  return arbiterAvailable;
}

export async function askArbiter(prompt: Prompt, answer: string): Promise<ArbiterVerdict | null> {
  if (!(await checkArbiter())) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch("/api/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        prompt: prompt.text,
        answer,
        knownExamples: prompt.entities.slice(0, 8).map((x) => x.name),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { verdict?: ArbiterVerdict | null };
    return body.verdict ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
