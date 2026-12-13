/**
 * Leaderboard fair play. A climb with 3+ "One in a Krillion" (100-point) answers is almost surely a cheat:
 * it still counts as a play (climber count, score chart, admin), but its name stays off the public board and
 * it doesn't push anyone else's rank down. supabase/migrations/005_krillions.sql mirrors this rule in SQL.
 */

export const KRILLION_PTS = 100;
/** The most krillions a climb can have and still show on the board. */
export const MAX_KRILLIONS_SHOWN = 2;

const ptsOf = (round: unknown): number | null =>
  round && typeof round === "object" && typeof (round as { pts?: unknown }).pts === "number" ? (round as { pts: number }).pts : null;

export function krillionCount(answers: unknown): number {
  return Array.isArray(answers) ? answers.filter((r) => ptsOf(r) === KRILLION_PTS).length : 0;
}

export function isHiddenFromBoard(answers: unknown): boolean {
  return krillionCount(answers) > MAX_KRILLIONS_SHOWN;
}
