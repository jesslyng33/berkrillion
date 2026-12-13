import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The top tier: finding one of these can claim "First found by". */
export const GEM_PTS = 100;

/** promptId → the display name of whoever first found that prompt's 100-point answer on this date. */
export type FirstFinds = Record<string, string>;

export async function firstFindsFor(db: SupabaseClient, date: string): Promise<FirstFinds | null> {
  const { data, error } = await db.from("first_finds").select("prompt_id, name").eq("date", date);
  if (error) {
    console.warn(`[berkrillion] first_finds read failed: ${error.message}`);
    return null;
  }
  return Object.fromEntries((data ?? []).map((r) => [r.prompt_id as string, r.name as string]));
}

/** Claims every 100-point answer in a run. The first insert per (date, prompt) wins; repeats are ignored. */
export async function claimFirstFinds(
  db: SupabaseClient,
  claim: { date: string; playerId: string; name: string; runId: string; answers: readonly { promptId: string; pts: number }[] },
): Promise<void> {
  const rows = claim.answers
    .filter((a) => a.pts >= GEM_PTS)
    .map((a) => ({ date: claim.date, prompt_id: a.promptId, player_id: claim.playerId, name: claim.name, run_id: claim.runId }));
  if (!rows.length) return;
  const { error } = await db.from("first_finds").upsert(rows, { onConflict: "date,prompt_id", ignoreDuplicates: true });
  if (error) console.warn(`[berkrillion] first_finds claim failed: ${error.message}`);
}
