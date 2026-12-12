import { NextResponse } from "next/server";
import { z } from "zod";
import { PROMPTS_BY_ID } from "@/data/bank";
import { isPlacePrompt, nameFits, placeKey, typeFits } from "@/lib/game/places";
import { matchLocal } from "@/lib/game/resolver";
import { supabaseServer } from "@/lib/leaderboard/server";
import { placesKey, searchBerkeley } from "@/lib/places/google";

/**
 * POST { promptId, answer }: is this guess a real place for a place prompt?
 *
 * Only for guesses the list doesn't have. Answers:
 * - { verdict: "bank", entityName }  Google's place is already on the list under another name: score that answer.
 * - { verdict: "place" }             a real place of the right kind in Berkeley: scores PLACES_PTS.
 * - { verdict: "no" }                not found, wrong kind of place, or closed.
 * - { available: false }             no key, not a place prompt, or Google failed: the game treats it as a miss.
 *
 * Each (prompt, guess) is looked up once and saved in place_verdicts (only Google's place id is stored), so repeats
 * are free and the leaderboard can count them. "No" answers are re-checked after a week, in case a place just opened.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ promptId: z.string().max(120), answer: z.string().max(80) });

const RECHECK_NO_AFTER_MS = 7 * 24 * 3600 * 1000;
const PER_MINUTE = 10;
const hits = new Map<string, number[]>();

/** A few checks a minute per visitor, so nobody can burn the Google quota. Per server instance; Google's quota is the hard cap. */
function allowed(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= PER_MINUTE) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

type Verdict = { verdict: "bank"; entityName: string } | { verdict: "place" } | { verdict: "no" };

export async function POST(req: Request) {
  const key = placesKey();
  if (!key) return NextResponse.json({ available: false });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { promptId, answer } = parsed.data;
  const prompt = PROMPTS_BY_ID.get(promptId);
  if (!prompt || !isPlacePrompt(promptId)) return NextResponse.json({ available: false });

  const answerKey = placeKey(answer);
  if (answerKey.replace(/ /g, "").length < 3) return NextResponse.json({ verdict: "no" } satisfies Verdict);
  const onList = matchLocal(prompt, answer);
  if (onList?.via === "exact") return NextResponse.json({ verdict: "bank", entityName: onList.entity.name } satisfies Verdict);

  const db = supabaseServer();
  if (db) {
    const { data: saved } = await db
      .from("place_verdicts")
      .select("valid, entity_name, times_seen, checked_at")
      .eq("prompt_id", promptId)
      .eq("answer_key", answerKey)
      .maybeSingle();
    const fresh = saved && (saved.valid || Date.now() - Date.parse(saved.checked_at) < RECHECK_NO_AFTER_MS);
    if (saved && fresh) {
      void db.from("place_verdicts").update({ times_seen: saved.times_seen + 1 }).eq("prompt_id", promptId).eq("answer_key", answerKey).then();
      return NextResponse.json(
        (!saved.valid ? { verdict: "no" } : saved.entity_name ? { verdict: "bank", entityName: saved.entity_name } : { verdict: "place" }) satisfies Verdict,
      );
    }
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) return NextResponse.json({ available: false });

  let places;
  try {
    places = await searchBerkeley(answer, key);
  } catch (err) {
    console.warn(`[berkrillion] Google Places check failed: ${(err as Error).message}`);
    return NextResponse.json({ available: false });
  }

  const hit = places.find((p) => p.businessStatus !== "CLOSED_PERMANENTLY" && typeFits(promptId, p.types) && nameFits(answer, p.name));
  // Google's name may be one the list already has ("Cheese Board Pizza" for "cheeseboard collective").
  const listed = hit ? matchLocal(prompt, hit.name) : null;
  const verdict: Verdict = !hit ? { verdict: "no" } : listed?.via === "exact" ? { verdict: "bank", entityName: listed.entity.name } : { verdict: "place" };

  if (db) {
    const { error } = await db.from("place_verdicts").upsert({
      prompt_id: promptId,
      answer_key: answerKey,
      valid: !!hit,
      place_id: hit?.id ?? null,
      entity_name: verdict.verdict === "bank" ? verdict.entityName : null,
      checked_at: new Date().toISOString(),
    });
    if (error) console.warn(`[berkrillion] could not save place verdict: ${error.message}`);
  }
  return NextResponse.json(verdict);
}
