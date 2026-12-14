import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * "N other players answered the same thing": how many other players' saved climbs on a date matched the same answer
 * for a prompt. Counted in the database by `same_answer_count` (migration 008), from `runs` (every finished climb, ranked or replay), one per player however many times they
 * played. Only ever asked for after the server itself judged a guess a match (see /api/judge), so nobody can probe
 * counts for made-up answers to learn what's on the list.
 */

/** Plenty for any realistic day; past this the count is a floor, not exact. */
const MAX_ROWS = 20_000;
/** The count is a nice-to-have: never hold up a verdict longer than this for it. */
export const SAME_ANSWER_TIMEOUT_MS = 800;

/** Distinct players among the rows, leaving out `me`. Pure, so it can be tested without a database. */
export function countOtherPlayers(rows: readonly { player_id: string }[], me: string | null): number {
  const players = new Set(rows.map((r) => r.player_id));
  if (me) players.delete(me);
  return players.size;
}

/** The jsonb containment filter for runs whose answers include this prompt matched to this name. */
export const answersFilter = (promptId: string, name: string): string => JSON.stringify([{ promptId, matched: name }]);

/** The count, or null when it can't be had (no database, query failed, or too slow). */
export async function sameAnswerCount(
  db: SupabaseClient | null,
  q: { date: string; promptId: string; name: string; playerId: string | null },
  timeoutMs = SAME_ANSWER_TIMEOUT_MS,
): Promise<number | null> {
  if (!db) return null;
  const query = (async () => {
    // Preferred: the database counts and sends back one number (same_answer_count, migration 008).
    const rpc = await db.rpc("same_answer_count", {
      p_date: q.date,
      p_prompt: q.promptId,
      p_name: q.name,
      p_player: q.playerId,
    });
    if (!rpc.error && typeof rpc.data === "number") return rpc.data;
    if (rpc.error) console.warn(`[berkrillion] same_answer_count rpc failed, counting rows instead: ${rpc.error.message}`);

    // Fallback (e.g. before migration 008 is run): fetch the matching runs and count players here.
    const { data, error } = await db
      .from("runs")
      .select("player_id")
      .eq("date", q.date)
      // JSON text, not a JS array: supabase-js would send an array as a Postgres array literal, which jsonb rejects.
      .filter("answers", "cs", answersFilter(q.promptId, q.name))
      .limit(MAX_ROWS);
    if (error) {
      console.warn(`[berkrillion] same-answer count failed: ${error.message}`);
      return null;
    }
    return countOtherPlayers((data ?? []) as { player_id: string }[], q.playerId);
  })();
  const timeout = new Promise<null>((done) => setTimeout(() => done(null), timeoutMs));
  return Promise.race([query, timeout]).catch(() => null);
}
