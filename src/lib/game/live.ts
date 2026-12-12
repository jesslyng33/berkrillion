/**
 * Live answer checks: one more chance for a guess the answer list doesn't have.
 *
 * Each prompt's "live" setting in src/data/prompts/upcoming.json says whether it has one:
 * - google_places: a real place of the right type in the right area (places.ts).
 * - wikidata: a real person or thing matching a Wikidata condition (wikidataQuery.ts).
 *
 * The list always comes first: only a guess with no exact or close match on the list is checked. A confirmed answer
 * scores the setting's `pts` (default LIVE_PTS). The request is made by the server (src/app/api/check/route.ts) and
 * saved in answer_checks, so the leaderboard can count it.
 */
import { PROMPTS_BY_ID } from "@/data/bank";
import type { LiveCheck, Prompt, Tier } from "@/data/schema";
import { normalizeTokens } from "./resolver";

export type LiveSource = LiveCheck["source"];

/** Default points for an answer a live check confirms but the list doesn't have: Senior. */
export const LIVE_PTS: Tier = 85;

/** A prompt's live check, or null when it has none. */
export function liveCheckOf(prompt: Pick<Prompt, "live"> | undefined): LiveCheck | null {
  return prompt?.live || null;
}

export const liveCheck = (promptId: string): LiveCheck | null => liveCheckOf(PROMPTS_BY_ID.get(promptId));
export const isLivePrompt = (promptId: string): boolean => liveCheck(promptId) !== null;
export const livePts = (check: LiveCheck): Tier => check.pts ?? LIVE_PTS;

/** The key a guess is saved under: its normalized words ("The Cheese Board!" → "cheese board"). */
export function liveKey(raw: string): string {
  return normalizeTokens(raw).join(" ");
}
