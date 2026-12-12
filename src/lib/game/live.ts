/**
 * Live answer checks: one more chance for a guess the answer list doesn't have.
 *
 * - Place prompts ask Google Places whether it's a real place of the right kind in Berkeley (places.ts).
 * - People prompts ask Wikidata whether it's a real person with the right Berkeley link (people.ts).
 *
 * A confirmed answer scores LIVE_PTS: it wasn't on the list, so it's a deep cut. The request is made by the
 * server (src/app/api/check/route.ts) and saved in answer_checks, so the leaderboard can count it.
 */
import type { Tier } from "@/data/schema";
import { isPeoplePrompt } from "./people";
import { isPlacePrompt } from "./places";
import { normalizeTokens } from "./resolver";

export type LiveSource = "google_places" | "wikidata";

/** Points for an answer a live check confirms but the list doesn't have: Senior. */
export const LIVE_PTS: Tier = 85;

export function liveSource(promptId: string): LiveSource | null {
  if (isPlacePrompt(promptId)) return "google_places";
  if (isPeoplePrompt(promptId)) return "wikidata";
  return null;
}

export const isLivePrompt = (promptId: string): boolean => liveSource(promptId) !== null;

/** The key a guess is saved under: its normalized words ("The Cheese Board!" → "cheese board"). */
export function liveKey(raw: string): string {
  return normalizeTokens(raw).join(" ");
}
