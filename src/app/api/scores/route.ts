import { NextResponse } from "next/server";
import { z } from "zod";
import { BERKELEY_PROMPTS } from "@/data/berkeleyPrompts";
import { addDays, pacificDateKey, promptsForDate, ROUNDS_PER_DAY } from "@/lib/dailySeed";
import { feetFor, matchLocal } from "@/lib/resolver";
import { supabaseServer } from "@/lib/supabaseServer";
import { readSavedRuling } from "@/lib/aiJudge";

/**
 * Daily leaderboard.
 *
 * POST: submit today's climb. The browser sends what was typed each round, never a score;
 *       the server re-scores it against that date's prompts, so a faked score can't be posted.
 * GET:  the board for a date (today by default): top rows, plus the asking player's own rank.
 *
 * The board "resets" at Pacific midnight only because "today" becomes a new date; nothing is deleted.
 * With SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY unset, both return { available: false }.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOP_N = 10;
/** A climb started just before midnight can still be submitted for that day this long after. */
const GRACE_MINUTES = 15;
const DEFAULT_NAME = "Anonymous Bear";
const NAME_MAX = 20;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SubmitSchema = z.object({
  date: z.string().regex(DATE_RE),
  playerId: z.uuid(),
  name: z.string().max(200),
  rounds: z
    .array(
      z.object({
        answer: z.string().max(80),
        /** Set when the player took a "Did you mean …?" suggestion; checked against the prompt. */
        entityName: z.string().max(120).nullable(),
      }),
    )
    .length(ROUNDS_PER_DAY),
});

/** Minutes since midnight in Pacific time. */
function pacificMinutes(d = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** The server decides which day counts; the browser's clock is never trusted. */
function acceptedDate(requested: string): string | null {
  const today = pacificDateKey();
  if (requested === today) return today;
  if (requested === addDays(today, -1) && pacificMinutes() < GRACE_MINUTES) return requested;
  return null;
}

function cleanName(raw: string): string {
  const name = raw
    .replace(/[\p{C}]/gu, "") // control and invisible characters
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  return name || DEFAULT_NAME;
}

type Row = { name: string; score: number; feet: number; created_at: string };

/** Standard competition ranking: ties share a rank (1, 2, 2, 4). Rows arrive sorted by score. */
function ranked(rows: Row[]) {
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || r.score !== rows[i - 1].score) rank = i + 1;
    return { rank, name: r.name, score: r.score, feet: r.feet };
  });
}

export async function POST(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const body = SubmitSchema.safeParse(json);
  if (!body.success) return NextResponse.json({ error: "Invalid submission." }, { status: 400 });

  const date = acceptedDate(body.data.date);
  if (!date) return NextResponse.json({ error: "That day's leaderboard is closed." }, { status: 409 });

  // Re-score every round against the real prompts for that date.
  const prompts = promptsForDate(date, BERKELEY_PROMPTS);
  const answers = await Promise.all(
    body.data.rounds.map(async (r, i) => {
      const prompt = prompts[i];
      const picked = r.entityName ? prompt.entities.find((e) => e.name === r.entityName) : undefined;
      const entity = picked ?? (r.answer.trim() ? matchLocal(prompt, r.answer)?.entity : undefined);
      if (entity) return { promptId: prompt.id, typed: r.answer, matched: entity.name, pts: entity.pts, via: "bank" };
      // Not in the bank: count it only if the AI judge already accepted it (saved ruling; no new AI calls here).
      const ruling = r.answer.trim() ? await readSavedRuling(prompt.id, r.answer) : null;
      return ruling?.valid
        ? { promptId: prompt.id, typed: r.answer, matched: ruling.name, pts: ruling.pts, via: "ai" }
        : { promptId: prompt.id, typed: r.answer, matched: null, pts: 0, via: "none" };
    }),
  );
  const score = answers.reduce((sum, a) => sum + a.pts, 0);
  const feet = feetFor(score);

  // First climb of the day wins: a repeat submission from the same player is ignored.
  const { error: insertError } = await db
    .from("daily_scores")
    .upsert(
      { date, player_id: body.data.playerId, name: cleanName(body.data.name), score, feet, answers },
      { onConflict: "date,player_id", ignoreDuplicates: true },
    );
  if (insertError) {
    console.warn(`[berkrillion] score insert failed: ${insertError.message}`);
    return NextResponse.json({ available: true, error: "Could not save score." }, { status: 502 });
  }

  return NextResponse.json({ available: true, date, score, feet });
}

export async function GET(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false });

  const params = new URL(req.url).searchParams;
  const asked = params.get("date");
  const date = asked && DATE_RE.test(asked) ? asked : pacificDateKey();
  const playerId = z.uuid().safeParse(params.get("player")).data ?? null;

  const { data, error, count } = await db
    .from("daily_scores")
    .select("name, score, feet, created_at", { count: "exact" })
    .eq("date", date)
    .order("score", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(TOP_N);
  if (error) {
    console.warn(`[berkrillion] leaderboard read failed: ${error.message}`);
    return NextResponse.json({ available: true, error: "Could not load leaderboard." }, { status: 502 });
  }

  let me: { rank: number; name: string; score: number; feet: number } | null = null;
  if (playerId) {
    const { data: mine } = await db
      .from("daily_scores")
      .select("name, score, feet")
      .eq("date", date)
      .eq("player_id", playerId)
      .maybeSingle();
    if (mine) {
      const { count: ahead } = await db
        .from("daily_scores")
        .select("id", { count: "exact", head: true })
        .eq("date", date)
        .gt("score", mine.score);
      me = { rank: (ahead ?? 0) + 1, name: mine.name, score: mine.score, feet: mine.feet };
    }
  }

  return NextResponse.json({ available: true, date, total: count ?? 0, top: ranked(data ?? []), me });
}
