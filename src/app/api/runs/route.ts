import { NextResponse } from "next/server";
import { z } from "zod";
import { ROUNDS_PER_DAY } from "@/lib/daily/calendar";
import { boardFor, standingIn } from "@/lib/leaderboard/distribution";
import { dayScores } from "@/lib/leaderboard/runs";
import { acceptedDate, cleanName, replayableDate, scoreRounds } from "@/lib/leaderboard/scoring";
import { supabaseServer } from "@/lib/leaderboard/server";
import { liveApprovals } from "@/lib/live/approvals";
import { ContentUnavailableError, dayPrompts } from "@/lib/content/server";
import { newShareId } from "@/lib/leaderboard/shareId";

/**
 * Saves every finished climb (ranked daily and replays) to `runs`, with a short id for its share link.
 * A daily climb on today's date also goes on the leaderboard (daily_scores; the first one per player counts).
 * Scores are worked out here from what was typed, never taken from the browser.
 * Returns the run's id, the day's real scores and where this one stands.
 * With Supabase unset it returns { available: false } and the game carries on without it.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sfo1";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** The top tier ("1 in a Berkrillion"): the answers the results card reveals after a climb. */
const GEM_PTS = 100;

const RunSchema = z.object({
  date: z.string().regex(DATE_RE),
  mode: z.enum(["daily", "archive"]),
  playerId: z.uuid(),
  name: z.string().max(200),
  rounds: z
    .array(z.object({ answer: z.string().max(80), entityName: z.string().max(120).nullable() }))
    .length(ROUNDS_PER_DAY),
});

/* Small per-visitor limit so nobody can flood the table. Per server instance. */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();
function overLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();
  return recent.length + 1 > MAX_PER_WINDOW;
}

export async function POST(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (overLimit(ip)) return NextResponse.json({ available: true, error: "Slow down." }, { status: 429 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const body = RunSchema.safeParse(json);
  if (!body.success) return NextResponse.json({ error: "Invalid run." }, { status: 400 });
  const { mode, playerId, rounds } = body.data;

  // A daily climb counts for the leaderboard only on the day itself; anything else is saved as a replay.
  const rankedDate = mode === "daily" ? acceptedDate(body.data.date) : null;
  const date = rankedDate ?? body.data.date;
  if (!rankedDate && !replayableDate(date)) return NextResponse.json({ error: "That day can't be played yet." }, { status: 409 });

  let prompts;
  try {
    prompts = await dayPrompts(date);
  } catch (err) {
    if (!(err instanceof ContentUnavailableError)) console.warn(`[berkrillion] could not load ${date}'s prompts: ${(err as Error).message}`);
    return NextResponse.json({ available: true, error: "Could not load that day's prompts." }, { status: 503 });
  }
  if (prompts.length !== rounds.length) return NextResponse.json({ error: "Invalid run." }, { status: 400 });
  const { answers, tiers, score, feet } = scoreRounds(prompts, rounds, await liveApprovals(db, prompts, rounds));
  const name = cleanName(body.data.name);
  const id = newShareId();

  const { error: runError } = await db
    .from("runs")
    .insert({ id, date, player_id: playerId, name, mode: rankedDate ? "daily" : "archive", score, feet, tiers, answers });
  if (runError) {
    console.warn(`[berkrillion] run insert failed: ${runError.message}`);
    return NextResponse.json({ available: true, error: "Could not save run." }, { status: 502 });
  }

  let onBoard = false;
  if (rankedDate) {
    // First climb of the day wins: a repeat from the same player is ignored.
    const { error } = await db
      .from("daily_scores")
      .upsert({ date, player_id: playerId, name, score, feet, answers }, { onConflict: "date,player_id", ignoreDuplicates: true });
    if (error) console.warn(`[berkrillion] score insert failed: ${error.message}`);
    else onBoard = true;
  }

  // The day's real scores, so the card can draw where this one stands (filled out with simulated ones while few have played).
  const scores = (await dayScores(db, date)) ?? [];
  const standing = standingIn(boardFor(date, scores).scores, score, onBoard);
  // Only now, with the climb saved, does the player get each prompt's 100-point answers (the results card shows them).
  const gems = Object.fromEntries(prompts.map((p) => [p.id, p.entities.filter((e) => e.pts === GEM_PTS).map((e) => e.name)]));
  return NextResponse.json({ available: true, id, date, score, feet, standing, scores, gems });
}
