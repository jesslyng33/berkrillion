/**
 * All-time player standings for /admin/players, built from daily_scores (the ranked first climb of each day)
 * and runs (every finished game, replays included). A player is a browser id: there are no accounts, and the
 * name is whatever they typed last.
 */

export interface ScoreRow {
  player_id: string;
  date: string;
  name: string;
  score: number;
  created_at: string;
}

export interface RunRow {
  player_id: string;
  date: string;
  mode: "daily" | "archive";
}

export interface PlayerRow {
  rank: number;
  playerId: string;
  name: string;
  /** Names this browser used before, most recent first. */
  otherNames: string[];
  total: number;
  days: number;
  best: number;
  average: number;
  /** Finished games of any kind (from runs). */
  games: number;
  /** Of those, replays of past days. */
  replays: number;
  firstPlayed: string | null;
  lastPlayed: string | null;
}

interface Acc {
  scores: ScoreRow[];
  games: number;
  replays: number;
  lastRun: string | null;
}

function group(scores: readonly ScoreRow[], runs: readonly RunRow[]): Map<string, Acc> {
  const byPlayer = new Map<string, Acc>();
  const get = (id: string) => byPlayer.get(id) ?? byPlayer.set(id, { scores: [], games: 0, replays: 0, lastRun: null }).get(id)!;
  for (const s of scores) get(s.player_id).scores.push(s);
  for (const r of runs) {
    const acc = get(r.player_id);
    acc.games += 1;
    if (r.mode === "archive") acc.replays += 1;
    if (!acc.lastRun || r.date > acc.lastRun) acc.lastRun = r.date;
  }
  return byPlayer;
}

function toRow(playerId: string, acc: Acc): Omit<PlayerRow, "rank"> {
  const ordered = [...acc.scores].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const names = [...new Set(ordered.map((s) => s.name).reverse())];
  const total = ordered.reduce((sum, s) => sum + s.score, 0);
  const days = ordered.length;
  return {
    playerId,
    name: names[0] ?? "(replays only)",
    otherNames: names.slice(1),
    total,
    days,
    best: days ? Math.max(...ordered.map((s) => s.score)) : 0,
    average: days ? Math.round(total / days) : 0,
    games: acc.games,
    replays: acc.replays,
    firstPlayed: ordered[0]?.date ?? null,
    lastPlayed: ordered.at(-1)?.date ?? acc.lastRun,
  };
}

/** One row per player, highest total first; equal totals share a rank, fewer days played listed first. */
export function aggregatePlayers(scores: readonly ScoreRow[], runs: readonly RunRow[]): PlayerRow[] {
  const sorted = [...group(scores, runs)]
    .map(([id, acc]) => toRow(id, acc))
    .sort((a, b) => b.total - a.total || a.days - b.days || b.best - a.best);
  return sorted.map((r, i) => {
    let first = i;
    while (first > 0 && sorted[first - 1].total === r.total) first -= 1;
    return { ...r, rank: first + 1 };
  });
}
