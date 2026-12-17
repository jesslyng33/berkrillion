import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isHiddenFromBoard, krillionCount } from "@/lib/leaderboard/fairPlay";
import { aggregatePlayers, type PlayerRow, type RunRow, type ScoreRow } from "./players";

/** Supabase (PostgREST) returns at most 1000 rows per request, so read in pages. */
const PAGE = 1000;
const MAX_ROWS = 500_000;

type Filter = { column: string; value: string } | null;

/**
 * Admin reads are kept for a minute, so clicking between days and pages doesn't re-read every table (Supabase
 * sometimes takes 10+ seconds). The pages say how old their data is.
 */
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at <= CACHE_MS) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key)); // never keep a failure
  return value;
}

/** When the oldest of the given cached reads was made (ms since epoch), for the "data as of" note. */
export function cachedAt(...keys: string[]): number {
  return Math.min(Date.now(), ...keys.map((k) => cache.get(k)?.at ?? Date.now()));
}

export const ALL_TIME_KEY = "all-time";
export const DAYS_KEY = "days";
export const dayKey = (date: string) => `day:${date}`;

async function readPage<T>(
  db: SupabaseClient,
  table: string,
  columns: string,
  filter: Filter,
  from: number,
  withCount = false,
): Promise<{ rows: T[]; count: number | null }> {
  const base = db.from(table).select(columns, withCount ? { count: "exact" } : undefined);
  const query = filter ? base.eq(filter.column, filter.value) : base;
  // created_at then id: a stable order, so no row is skipped or repeated between pages.
  const { data, error, count } = await query
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + PAGE - 1);
  if (error) throw new Error(`${table}: ${error.message}`);
  return { rows: (data ?? []) as T[], count: count ?? null };
}

/** Every matching row: the first page tells how many there are, then the other pages are read at the same time. */
async function readAll<T>(db: SupabaseClient, table: string, columns: string, filter: Filter = null): Promise<T[]> {
  const first = await readPage<T>(db, table, columns, filter, 0, true);
  const total = Math.min(first.count ?? first.rows.length, MAX_ROWS);
  const starts: number[] = [];
  for (let from = PAGE; from < total; from += PAGE) starts.push(from);
  const rest = await Promise.all(starts.map((from) => readPage<T>(db, table, columns, filter, from)));
  return [first.rows, ...rest.map((r) => r.rows)].flat();
}

/** Pacific dates that have ranked climbs, newest first, with how many played. */
export function playedDays(db: SupabaseClient): Promise<{ date: string; players: number }[]> {
  return cached(DAYS_KEY, async () => countDays(await readAll<{ date: string }>(db, "daily_scores", "date")));
}

/** The newest date anyone finished a ranked climb on, or null when nobody has. */
export async function latestPlayedDate(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.from("daily_scores").select("date").order("date", { ascending: false }).limit(1);
  if (error) throw new Error(`daily_scores: ${error.message}`);
  return (data?.[0] as { date: string } | undefined)?.date ?? null;
}

function countDays(rows: readonly { date: string }[]): { date: string; players: number }[] {
  const perDay = new Map<string, number>();
  for (const r of rows) perDay.set(r.date, (perDay.get(r.date) ?? 0) + 1);
  return [...perDay].map(([date, players]) => ({ date, players })).sort((a, b) => b.date.localeCompare(a.date));
}

export interface RoundAnswer {
  promptId: string;
  typed: string;
  matched: string | null;
  pts: number;
  via: string;
}

export interface DayEntry {
  rank: number;
  playerId: string;
  name: string;
  score: number;
  feet: number;
  at: string;
  answers: RoundAnswer[];
  /** 100-point answers in this climb; too many keeps it off the public board (src/lib/leaderboard/fairPlay.ts). */
  krillions: number;
  hidden: boolean;
  /** Other finished games this browser played on this date's puzzle (replays). */
  extraGames: number;
}

export interface Standings {
  allTime: PlayerRow[];
  /** Pacific dates that have ranked climbs, newest first, with how many played. */
  days: { date: string; players: number }[];
  games: number;
}

export function allTimeStandings(db: SupabaseClient): Promise<Standings> {
  return cached(ALL_TIME_KEY, () => readStandings(db));
}

async function readStandings(db: SupabaseClient): Promise<Standings> {
  const [scores, runs] = await Promise.all([
    readAll<ScoreRow>(db, "daily_scores", "player_id, date, name, score, created_at"),
    readAll<RunRow>(db, "runs", "player_id, date, mode, created_at"),
  ]);
  return { allTime: aggregatePlayers(scores, runs), days: countDays(scores), games: runs.length };
}

interface DayScoreRow {
  player_id: string;
  name: string;
  score: number;
  feet: number;
  created_at: string;
  answers: RoundAnswer[] | null;
}

/** Everyone's ranked climb on one date, best first (ties: earlier finish first), with what they typed. */
export function dayStandings(db: SupabaseClient, date: string): Promise<DayEntry[]> {
  return cached(dayKey(date), () => readDay(db, date));
}

async function readDay(db: SupabaseClient, date: string): Promise<DayEntry[]> {
  const [scores, runs] = await Promise.all([
    readAll<DayScoreRow>(db, "daily_scores", "player_id, name, score, feet, created_at, answers", { column: "date", value: date }),
    readAll<{ player_id: string }>(db, "runs", "player_id, created_at", { column: "date", value: date }),
  ]);
  const gamesBy = new Map<string, number>();
  for (const r of runs) gamesBy.set(r.player_id, (gamesBy.get(r.player_id) ?? 0) + 1);
  const sorted = [...scores].sort((a, b) => b.score - a.score || a.created_at.localeCompare(b.created_at));
  return sorted.map((s, i) => {
    let first = i;
    while (first > 0 && sorted[first - 1].score === s.score) first -= 1;
    return {
      rank: first + 1,
      playerId: s.player_id,
      name: s.name,
      score: s.score,
      feet: s.feet,
      at: s.created_at,
      answers: Array.isArray(s.answers) ? s.answers : [],
      krillions: krillionCount(s.answers),
      hidden: isHiddenFromBoard(s.answers, s.score),
      extraGames: Math.max((gamesBy.get(s.player_id) ?? 1) - 1, 0),
    };
  });
}
