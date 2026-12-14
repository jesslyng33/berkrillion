import type { RoundResult } from "@/lib/game/resolver";

/** Browser side of the daily leaderboard. Talks only to /api/scores, never to Supabase directly. */

const PLAYER_ID_KEY = "berkrillion-player-id";

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  feet: number;
}

export interface Board {
  available: boolean;
  date?: string;
  total?: number;
  top?: BoardRow[];
  me?: BoardRow | null;
}

/** A random id for this browser, so one player gets one leaderboard row per day. No account needed. */
export function playerId(): string {
  let id = localStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = randomUuid();
    localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

/**
 * A random v4 UUID. crypto.randomUUID only exists on secure pages (https, or localhost), so a phone testing the dev
 * server at http://<laptop's address>:3000 doesn't have it; getRandomValues works everywhere.
 */
export function randomUuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface Standing {
  betterThan: number;
  topPct: number;
  total: number;
}

export interface SavedRun {
  /** Share id: the run's link is /s/<id>. */
  id: string;
  score: number;
  feet: number;
  /** null when fewer than a handful of people have played that day. */
  standing: Standing | null;
  /** Every ranked score that day (real players only), for the chart. */
  scores: number[];
  /** Each prompt's 100-point answers, by prompt id: sent only once a climb is saved, for the results card. */
  gems: Record<string, string[]>;
}

const isGems = (v: unknown): v is Record<string, string[]> =>
  !!v && typeof v === "object" && Object.values(v).every((names) => Array.isArray(names) && names.every((n) => typeof n === "string"));

/**
 * Saves a finished climb and returns its share id and standing. Sends answers, never the score:
 * the server works that out. "daily" = the player's first ranked climb today (it also goes on the
 * leaderboard); everything else is a replay. Returns null when saving isn't possible (offline, no Supabase).
 */
export async function submitRun(input: { date: string; mode: "daily" | "archive"; name: string; results: RoundResult[] }): Promise<SavedRun | null> {
  try {
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        date: input.date,
        mode: input.mode,
        playerId: playerId(),
        name: input.name,
        rounds: input.results.map((r) => ({ answer: r.answer, entityName: r.entityName })),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<SavedRun> & { available?: boolean };
    if (!data.available || !data.id) return null;
    return { id: data.id, score: data.score ?? 0, feet: data.feet ?? 0, standing: data.standing ?? null, scores: data.scores ?? [], gems: isGems(data.gems) ? data.gems : {} };
  } catch {
    return null;
  }
}

export async function fetchBoard(date: string): Promise<Board> {
  const res = await fetch(`/api/scores?date=${encodeURIComponent(date)}&player=${playerId()}`, { cache: "no-store" });
  if (!res.ok) return { available: false };
  return (await res.json()) as Board;
}

/** Every ranked score on a date (no names), for the "where you stand" chart. Empty when unavailable. */
export async function fetchDayScores(date: string): Promise<number[]> {
  try {
    const res = await fetch(`/api/board?date=${encodeURIComponent(date)}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { scores?: unknown };
    return Array.isArray(data.scores) ? data.scores.filter((n): n is number => typeof n === "number") : [];
  } catch {
    return [];
  }
}
