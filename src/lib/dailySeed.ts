import type { Prompt } from "@/data/schema";

/** Day #1 of BERKRILLION, as a Pacific-time calendar date. */
export const LAUNCH_DATE = "2026-10-30";
export const ROUNDS_PER_DAY = 7;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** YYYY-MM-DD for "now" in America/Los_Angeles, so the day flips at Pacific midnight. */
export function pacificDateKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const utcDays = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

/** 1-based puzzle number for a date key. */
export function dayNumber(key: string): number {
  return utcDays(key) - utcDays(LAUNCH_DATE) + 1;
}

export function addDays(key: string, delta: number): string {
  const d = new Date((utcDays(key) + delta) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function isYesterday(prev: string, today: string): boolean {
  return utcDays(today) - utcDays(prev) === 1;
}

export function weekdayOf(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function prettyDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function shuffle<T>(arr: readonly T[], rand: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The canonical prompts for a date: identical for every player.
 * Seeded shuffle, then a greedy pick that caps any one category at two.
 */
export function promptsForDate(key: string, all: readonly Prompt[], count = ROUNDS_PER_DAY): Prompt[] {
  const rand = mulberry32(hashString(`berkrillion:${key}`));
  const order = shuffle(all, rand);
  const picked: Prompt[] = [];
  const perCat = new Map<string, number>();
  for (const p of order) {
    if (picked.length >= count) break;
    const n = perCat.get(p.category) ?? 0;
    if (n >= 2) continue;
    perCat.set(p.category, n + 1);
    picked.push(p);
  }
  for (const p of order) {
    if (picked.length >= count) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return picked;
}

export function randomPrompts(pool: readonly Prompt[], count: number): Prompt[] {
  return shuffle(pool, Math.random).slice(0, count);
}
