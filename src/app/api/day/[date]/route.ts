import { NextResponse } from "next/server";
import { pacificDateKey } from "@/lib/daily/calendar";
import { ContentUnavailableError, dayPrompts } from "@/lib/content/server";
import { toPublicPrompt } from "@/lib/game/verdict";
import { replayableDate } from "@/lib/leaderboard/scoring";

/**
 * GET /api/day/YYYY-MM-DD → { date, prompts }: that day's questions, in order. Never any answers: guesses go to
 * /api/judge. Today and past days only (any day in dev, for ?day=N); a future day is a 404, so upcoming questions
 * can't be read ahead of time either.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sfo1";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Today's questions can still change (an edit is live within minutes); a past day's never do. */
const TODAY_CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=60";
const PAST_CACHE = "public, max-age=3600, s-maxage=86400";

export async function GET(_req: Request, { params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!DATE_RE.test(date) || !replayableDate(date)) return NextResponse.json({ error: "No puzzle for that day." }, { status: 404 });
  try {
    const prompts = (await dayPrompts(date)).map(toPublicPrompt);
    if (!prompts.length) return NextResponse.json({ error: "No puzzle for that day." }, { status: 404 });
    const cache = date >= pacificDateKey() ? TODAY_CACHE : PAST_CACHE;
    return NextResponse.json({ date, prompts }, { headers: { "Cache-Control": cache } });
  } catch (err) {
    if (!(err instanceof ContentUnavailableError)) console.warn(`[berkrillion] could not load ${date}: ${(err as Error).message}`);
    return NextResponse.json({ error: "Could not load the puzzle." }, { status: 503 });
  }
}
