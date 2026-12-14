import "server-only";
import type { LiveCheck, Prompt } from "@/data/schema";
import { liveCheckOf, liveKey } from "@/lib/game/live";
import { nameFits, typeFits } from "@/lib/game/places";
import { matchLocal } from "@/lib/game/resolver";
import { createRateLimiter } from "@/lib/http/rateLimit";
import { supabaseServer } from "@/lib/leaderboard/server";
import { placesKey, searchPlaces } from "@/lib/live/google";
import { checkWikidata } from "@/lib/live/wikidata";

/**
 * One more chance for a guess the answer list doesn't have: the prompt's "live" setting says whether to ask Google
 * Places or Wikidata, and for what (see src/lib/game/live.ts).
 *
 * - { verdict: "bank", entityName }  it's already on the list under another name: score that answer.
 * - { verdict: "live", name? }       real, and the right kind of answer for the prompt: scores livePts().
 * - { verdict: "no" }                not found, wrong kind, or closed.
 * - { available: false }             not a live prompt, no Google key, rate limited, or the source failed.
 *
 * Each (prompt, guess) is checked once and saved in answer_checks, so repeats are free and the leaderboard can count
 * them (src/lib/leaderboard/runs.ts reads them back). "No" answers are checked again after a week.
 */

export type LiveVerdict = { verdict: "bank"; entityName: string } | { verdict: "live"; name?: string } | { verdict: "no" } | { available: false };

const RECHECK_NO_AFTER_MS = 7 * 24 * 3600 * 1000;
/** Outside lookups a minute per visitor, so nobody can burn the Google quota. Saved answers don't count. */
const LOOKUPS_PER_MINUTE = 10;
const lookupAllowed = createRateLimiter(LOOKUPS_PER_MINUTE);

type Found = { id: string; name: string } | null;

function fromSaved(prompt: Prompt, valid: boolean, entityName: string | null): LiveVerdict {
  if (!valid) return { verdict: "no" };
  if (!entityName) return { verdict: "live" };
  const listed = matchLocal(prompt, entityName);
  if (listed?.via === "exact") return { verdict: "bank", entityName: listed.entity.name };
  return { verdict: "live", name: entityName };
}

/** Asks the prompt's live source. Undefined when there's nothing to ask with (no Google key); throws when it fails. */
async function ask(check: LiveCheck, answer: string): Promise<Found | undefined> {
  if (check.source === "wikidata") return checkWikidata(check.where, answer);
  const key = placesKey();
  if (!key) return undefined;
  const places = await searchPlaces(answer, check.area, key);
  const hit = places.find((p) => p.businessStatus !== "CLOSED_PERMANENTLY" && typeFits(check.types, p.types) && nameFits(answer, p.name));
  return hit ? { id: hit.id, name: hit.name } : null;
}

/** Live-checks a guess for a prompt. `ip` is for the rate limit. */
export async function liveVerdict(prompt: Prompt, answer: string, ip: string): Promise<LiveVerdict> {
  const check = liveCheckOf(prompt);
  if (!check) return { available: false };
  if (check.source === "google_places" && !placesKey()) return { available: false };

  const answerKey = liveKey(answer);
  if (answerKey.replace(/ /g, "").length < 3) return { verdict: "no" };
  const onList = matchLocal(prompt, answer);
  if (onList?.via === "exact") return { verdict: "bank", entityName: onList.entity.name };

  const db = supabaseServer();
  if (db) {
    const { data: saved } = await db
      .from("answer_checks")
      .select("valid, entity_name, times_seen, checked_at")
      .eq("prompt_id", prompt.id)
      .eq("answer_key", answerKey)
      .maybeSingle();
    const fresh = saved && (saved.valid || Date.now() - Date.parse(saved.checked_at) < RECHECK_NO_AFTER_MS);
    if (saved && fresh) {
      void db.from("answer_checks").update({ times_seen: saved.times_seen + 1 }).eq("prompt_id", prompt.id).eq("answer_key", answerKey).then();
      return fromSaved(prompt, saved.valid, saved.entity_name);
    }
  }

  if (!lookupAllowed(ip)) return { available: false };

  let hit: Found | undefined;
  try {
    hit = await ask(check, answer);
  } catch (err) {
    console.warn(`[berkrillion] live check (${check.source}) failed: ${(err as Error).message}`);
    return { available: false };
  }
  if (hit === undefined) return { available: false };

  // The source's name may be one the list already has ("Cheese Board Pizza" for "cheeseboard collective").
  const listed = hit ? matchLocal(prompt, hit.name) : null;
  const verdict: LiveVerdict = !hit
    ? { verdict: "no" }
    : listed?.via === "exact"
      ? { verdict: "bank", entityName: listed.entity.name }
      : { verdict: "live", name: hit.name };

  if (db) {
    const { error } = await db.from("answer_checks").upsert({
      prompt_id: prompt.id,
      answer_key: answerKey,
      source: check.source,
      valid: !!hit,
      external_id: hit?.id ?? null,
      entity_name: verdict.verdict === "bank" ? verdict.entityName : (hit?.name ?? null),
      checked_at: new Date().toISOString(),
    });
    if (error) console.warn(`[berkrillion] could not save answer check: ${error.message}`);
  }
  return verdict;
}
