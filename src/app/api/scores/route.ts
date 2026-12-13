import { NextResponse } from "next/server";
import { z } from "zod";
import { pacificDateKey, ROUNDS_PER_DAY } from "@/lib/daily/calendar";
import { acceptedDate, cleanName, scoreRounds } from "@/lib/leaderboard/scoring";
import { supabaseServer } from "@/lib/leaderboard/server";
import { liveApprovals } from "@/lib/live/approvals";
import { isHiddenFromBoard, MAX_KRILLIONS_SHOWN } from "@/lib/leaderboard/fairPlay";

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
  const { answers, score, feet } = scoreRounds(date, body.data.rounds, await liveApprovals(db, date, body.data.rounds));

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

  let board = await readBoardByColumn(db, date, playerId);
  if ("missingColumn" in board) {
    // supabase/migrations/005_krillions.sql hasn't run yet: filter the day's top climbs here instead.
    console.warn("[berkrillion] daily_scores.krillions is missing; run supabase/migrations/005_krillions.sql");
    board = await readBoardByScan(db, date, playerId);
  }
  if ("error" in board) {
    console.warn(`[berkrillion] leaderboard read failed: ${board.error}`);
    return NextResponse.json({ available: true, error: "Could not load leaderboard." }, { status: 502 });
  }
  return NextResponse.json({ available: true, date, ...board });
}

/*
 * Fair play (src/lib/leaderboard/fairPlay.ts): a climb with too many krillions stays out of the top rows and out
 * of everyone else's rank, but still counts in `total`. Its own player still sees their row, ranked as if shown.
 */

type Db = NonNullable<ReturnType<typeof supabaseServer>>;
type Me = { rank: number; name: string; score: number; feet: number } | null;
type BoardResult = { total: number; top: ReturnType<typeof ranked>; me: Me } | { error: string } | { missingColumn: true };

const UNDEFINED_COLUMN = "42703";

/** How many of the day's best climbs are read and filtered. Cheats score high, so they all land in here. */
const SCAN_ROWS = 300;

async function dayTotal(db: Db, date: string) {
  return db.from("daily_scores").select("id", { count: "exact", head: true }).eq("date", date);
}

async function myClimb(db: Db, date: string, playerId: string | null) {
  if (!playerId) return null;
  const { data } = await db.from("daily_scores").select("name, score, feet").eq("date", date).eq("player_id", playerId).maybeSingle();
  return data as { name: string; score: number; feet: number } | null;
}

/** The fast path, once daily_scores.krillions exists (supabase/migrations/005_krillions.sql). */
async function readBoardByColumn(db: Db, date: string, playerId: string | null): Promise<BoardResult> {
  const [topRes, totalRes, mine] = await Promise.all([
    db
      .from("daily_scores")
      .select("name, score, feet, created_at")
      .eq("date", date)
      .lte("krillions", MAX_KRILLIONS_SHOWN)
      .order("score", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(TOP_N),
    dayTotal(db, date),
    myClimb(db, date, playerId),
  ]);
  const failed = topRes.error ?? totalRes.error;
  if (failed) return failed.code === UNDEFINED_COLUMN ? { missingColumn: true } : { error: failed.message };
  let me: Me = null;
  if (mine) {
    const { count: ahead } = await db
      .from("daily_scores")
      .select("id", { count: "exact", head: true })
      .eq("date", date)
      .lte("krillions", MAX_KRILLIONS_SHOWN)
      .gt("score", mine.score);
    me = { rank: (ahead ?? 0) + 1, ...mine };
  }
  return { total: totalRes.count ?? 0, top: ranked(topRes.data ?? []), me };
}

/** Until the migration runs: read the day's best climbs with their answers and drop the hidden ones here. */
async function readBoardByScan(db: Db, date: string, playerId: string | null): Promise<BoardResult> {
  const [scanRes, totalRes, mine] = await Promise.all([
    db
      .from("daily_scores")
      .select("name, score, feet, created_at, answers")
      .eq("date", date)
      .order("score", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(SCAN_ROWS),
    dayTotal(db, date),
    myClimb(db, date, playerId),
  ]);
  const failed = scanRes.error ?? totalRes.error;
  if (failed) return { error: failed.message };
  const scanned = (scanRes.data ?? []) as (Row & { answers: unknown })[];
  const hidden = scanned.filter((r) => isHiddenFromBoard(r.answers));
  const shown = scanned.filter((r) => !isHiddenFromBoard(r.answers));
  let me: Me = null;
  if (mine) {
    const { count: ahead } = await db
      .from("daily_scores")
      .select("id", { count: "exact", head: true })
      .eq("date", date)
      .gt("score", mine.score);
    const hiddenAhead = hidden.filter((r) => r.score > mine.score).length;
    me = { rank: Math.max((ahead ?? 0) - hiddenAhead, 0) + 1, ...mine };
  }
  return { total: totalRes.count ?? 0, top: ranked(shown.slice(0, TOP_N)), me };
}
