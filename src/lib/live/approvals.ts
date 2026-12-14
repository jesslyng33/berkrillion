import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Prompt } from "@/data/schema";
import { liveLookups, type LiveApproval, type SubmittedRound } from "@/lib/leaderboard/scoring";

/**
 * The submitted guesses a live check (Google Places or Wikidata) confirmed (from answer_checks), for scoreRounds().
 * Only rows the server wrote count, so a player can't approve their own answer. Errors mean "none approved".
 */
export async function liveApprovals(db: SupabaseClient, prompts: readonly Prompt[], rounds: readonly SubmittedRound[]): Promise<Map<string, LiveApproval>> {
  const out = new Map<string, LiveApproval>();
  const lookups = liveLookups(prompts, rounds);
  if (!lookups.length) return out;
  const { data, error } = await db
    .from("answer_checks")
    .select("prompt_id, answer_key, entity_name")
    .eq("valid", true)
    .in("prompt_id", [...new Set(lookups.map((l) => l.promptId))])
    .in("answer_key", [...new Set(lookups.map((l) => l.answerKey))]);
  if (error) {
    console.warn(`[berkrillion] place approvals lookup failed: ${error.message}`);
    return out;
  }
  const wanted = new Set(lookups.map((l) => `${l.promptId}\u0000${l.answerKey}`));
  for (const row of data ?? []) {
    const k = `${row.prompt_id}\u0000${row.answer_key}`;
    if (wanted.has(k)) out.set(k, { entityName: row.entity_name });
  }
  return out;
}
