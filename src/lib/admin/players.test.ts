import { describe, expect, it } from "vitest";
import { aggregatePlayers, type RunRow, type ScoreRow } from "./players";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

const score = (player_id: string, date: string, score: number, name = "x", created_at = `${date}T10:00:00Z`): ScoreRow => ({
  player_id,
  date,
  name,
  score,
  created_at,
});
const run = (player_id: string, date: string, mode: "daily" | "archive" = "daily"): RunRow => ({ player_id, date, mode });

describe("aggregatePlayers", () => {
  it("returns nothing for no rows", () => {
    expect(aggregatePlayers([], [])).toEqual([]);
  });

  it("totals ranked days per player and sorts by total score", () => {
    const rows = aggregatePlayers(
      [score(A, "2026-12-11", 300), score(A, "2026-12-12", 200), score(B, "2026-12-12", 600)],
      [],
    );
    expect(rows.map((r) => [r.playerId, r.total, r.days, r.best, r.average])).toEqual([
      [B, 600, 1, 600, 600],
      [A, 500, 2, 300, 250],
    ]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
  });

  it("shows the latest name and keeps earlier ones", () => {
    const [row] = aggregatePlayers(
      [score(A, "2026-12-11", 100, "Oski"), score(A, "2026-12-12", 100, "oski bear"), score(A, "2026-12-13", 100, "oski bear")],
      [],
    );
    expect(row.name).toBe("oski bear");
    expect(row.otherNames).toEqual(["Oski"]);
    expect(row.firstPlayed).toBe("2026-12-11");
    expect(row.lastPlayed).toBe("2026-12-13");
  });

  it("counts every run, including replays, and players with only replays", () => {
    const rows = aggregatePlayers([score(A, "2026-12-12", 100)], [run(A, "2026-12-12"), run(A, "2026-12-11", "archive"), run(B, "2026-12-11", "archive")]);
    const a = rows.find((r) => r.playerId === A)!;
    const b = rows.find((r) => r.playerId === B)!;
    expect(a.games).toBe(2);
    expect(a.replays).toBe(1);
    expect(b).toMatchObject({ total: 0, days: 0, games: 1, replays: 1, rank: 2 });
  });

  it("gives ties the same rank and breaks them by fewer days played", () => {
    const rows = aggregatePlayers([score(A, "2026-12-11", 200), score(A, "2026-12-12", 200), score(B, "2026-12-12", 400)], []);
    expect(rows.map((r) => [r.playerId, r.rank])).toEqual([
      [B, 1],
      [A, 1],
    ]);
  });

  it("does not mutate its input", () => {
    const scores = [score(A, "2026-12-12", 1), score(A, "2026-12-11", 2)];
    const copy = structuredClone(scores);
    aggregatePlayers(scores, []);
    expect(scores).toEqual(copy);
  });
});
