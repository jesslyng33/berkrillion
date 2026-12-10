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
    id = crypto.randomUUID();
    localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

/** Sends today's answers (not the score: the server works that out). Safe to call more than once. */
export async function submitDailyScore(date: string, name: string, results: RoundResult[]): Promise<void> {
  await fetch("/api/scores", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      date,
      playerId: playerId(),
      name,
      rounds: results.map((r) => ({ answer: r.answer, entityName: r.entityName })),
    }),
  });
}

export async function fetchBoard(date: string): Promise<Board> {
  const res = await fetch(`/api/scores?date=${encodeURIComponent(date)}&player=${playerId()}`, { cache: "no-store" });
  if (!res.ok) return { available: false };
  return (await res.json()) as Board;
}
