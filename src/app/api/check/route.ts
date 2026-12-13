import { NextResponse } from "next/server";
import { z } from "zod";
import { PROMPTS_BY_ID } from "@/data/bank";
import type { Entity, LiveCheck, Prompt } from "@/data/schema";
import { liveKey } from "@/lib/game/live";
import { liveCheck } from "@/lib/game/liveServer";
import { nameFits, typeFits } from "@/lib/game/places";
import { matchLocal } from "@/lib/game/resolver";
import { supabaseServer } from "@/lib/leaderboard/server";
import { placesKey, searchPlaces } from "@/lib/live/google";
import { checkWikidata } from "@/lib/live/wikidata";

/**
 * POST { promptId, answer }: one more chance for a guess the answer list doesn't have.
 * The prompt's "live" setting says whether to ask Google Places or Wikidata, and for what (see src/lib/game/live.ts).
 *
 * Answers:
 * - { verdict: "bank", entityName, pts, note }  it's already on the list under another name: score that answer.
 * - { verdict: "live", name? }       real, and the right kind of answer for the prompt: scores LIVE_PTS.
 * - { verdict: "no" }                not found, wrong kind, or closed.
 * - { available: false }             not a live prompt, no Google key, or the source failed: the game treats it as a miss.
 *
 * Each (prompt, guess) is checked once and saved in answer_checks, so repeats are free and the leaderboard can count
 * them. "No" answers are checked again after a week.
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

type Verdict = { verdict: "bank"; entityName: string; pts: number; note: string } | { verdict: "live"; name?: string } | { verdict: "no" };
type Found = { id: string; name: string } | null;

/** "It's already on the list" for an answer, with what the browser needs to score it (it no longer has the list). */
const bank = (e: Entity): Verdict => ({ verdict: "bank", entityName: e.name, pts: e.pts, note: e.note });

function fromSaved(prompt: Prompt, valid: boolean, entityName: string | null): Verdict {
  if (!valid) return { verdict: "no" };
  if (!entityName) return { verdict: "live" };
  const listed = matchLocal(prompt, entityName);
  if (listed?.via === "exact") return bank(listed.entity);
  return { verdict: "live", name: entityName };
}

/** Asks the prompt's live source. Null when there's nothing to ask with (no Google key); throws when the source fails. */
async function ask(check: LiveCheck, answer: string): Promise<Found | undefined> {
  if (check.source === "wikidata") return checkWikidata(check.where, answer);
  const key = placesKey();
  if (!key) return undefined;
  const places = await searchPlaces(answer, check.area, key);
  const hit = places.find((p) => p.businessStatus !== "CLOSED_PERMANENTLY" && typeFits(check.types, p.types) && nameFits(answer, p.name));
  return hit ? { id: hit.id, name: hit.name } : null;
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { promptId, answer } = parsed.data;
  const prompt = PROMPTS_BY_ID.get(promptId);
  const check = liveCheck(promptId);
  if (!prompt || !check) return NextResponse.json({ available: false });
  if (check.source === "google_places" && !placesKey()) return NextResponse.json({ available: false });

  const answerKey = liveKey(answer);
  if (answerKey.replace(/ /g, "").length < 3) return NextResponse.json({ verdict: "no" } satisfies Verdict);
  const onList = matchLocal(prompt, answer);
  if (onList?.via === "exact") return NextResponse.json(bank(onList.entity));

  const db = supabaseServer();
  if (db) {
    const { data: saved } = await db
      .from("answer_checks")
      .select("valid, entity_name, times_seen, checked_at")
      .eq("prompt_id", promptId)
      .eq("answer_key", answerKey)
      .maybeSingle();
    const fresh = saved && (saved.valid || Date.now() - Date.parse(saved.checked_at) < RECHECK_NO_AFTER_MS);
    if (saved && fresh) {
      void db.from("answer_checks").update({ times_seen: saved.times_seen + 1 }).eq("prompt_id", promptId).eq("answer_key", answerKey).then();
      return NextResponse.json(fromSaved(prompt, saved.valid, saved.entity_name) satisfies Verdict);
    }
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) return NextResponse.json({ available: false });

  let hit: Found | undefined;
  try {
    hit = await ask(check, answer);
  } catch (err) {
    console.warn(`[berkrillion] live check (${check.source}) failed: ${(err as Error).message}`);
    return NextResponse.json({ available: false });
  }
  if (hit === undefined) return NextResponse.json({ available: false });

  // The source's name may be one the list already has ("Cheese Board Pizza" for "cheeseboard collective").
  const listed = hit ? matchLocal(prompt, hit.name) : null;
  const verdict: Verdict = !hit
    ? { verdict: "no" }
    : listed?.via === "exact"
      ? bank(listed.entity)
      : { verdict: "live", name: hit.name };

  if (db) {
    const { error } = await db.from("answer_checks").upsert({
      prompt_id: promptId,
      answer_key: answerKey,
      source: check.source,
      valid: !!hit,
      external_id: hit?.id ?? null,
      entity_name: verdict.verdict === "bank" ? verdict.entityName : (hit?.name ?? null),
      checked_at: new Date().toISOString(),
    });
    if (error) console.warn(`[berkrillion] could not save answer check: ${error.message}`);
  }
  return NextResponse.json(verdict);
}
