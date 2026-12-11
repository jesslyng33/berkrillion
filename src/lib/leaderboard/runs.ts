import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isShareId } from "./shareId";

/** Server-side reads for saved runs and a day's board. */

/** Enough for any realistic day; the chart only needs the shape. */
const MAX_BOARD_ROWS = 20_000;

export interface SavedRun {
  id: string;
  date: string;
  name: string;
  mode: "daily" | "archive";
  score: number;
  feet: number;
  tiers: number[];
}

/** Every ranked score on a date's board (daily_scores), or null when it can't be read. */
export async function dayScores(db: SupabaseClient, date: string): Promise<number[] | null> {
  const { data, error } = await db.from("daily_scores").select("score").eq("date", date).limit(MAX_BOARD_ROWS);
  if (error) {
    console.warn(`[berkrillion] board read failed: ${error.message}`);
    return null;
  }
  return (data ?? []).map((r: { score: number }) => r.score);
}

/** A saved run by share id, or null when the id is malformed or unknown. */
export async function readRun(db: SupabaseClient, id: string): Promise<SavedRun | null> {
  if (!isShareId(id)) return null;
  const { data, error } = await db.from("runs").select("id, date, name, mode, score, feet, tiers").eq("id", id).maybeSingle();
  if (error) {
    console.warn(`[berkrillion] run read failed: ${error.message}`);
    return null;
  }
  return (data as SavedRun | null) ?? null;
}
