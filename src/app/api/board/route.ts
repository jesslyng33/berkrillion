import { NextResponse } from "next/server";
import { pacificDateKey } from "@/lib/daily/calendar";
import { dayScores } from "@/lib/leaderboard/runs";
import { supabaseServer } from "@/lib/leaderboard/server";

/**
 * GET /api/board?date=YYYY-MM-DD → { available, date, scores }: every ranked score that day (no names),
 * for the "where you stand" chart. The browser fills it out with simulated scores while few have played.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false, scores: [] });
  const asked = new URL(req.url).searchParams.get("date");
  const date = asked && DATE_RE.test(asked) ? asked : pacificDateKey();
  const scores = await dayScores(db, date);
  if (!scores) return NextResponse.json({ available: true, date, scores: [], error: "Could not load scores." }, { status: 502 });
  return NextResponse.json({ available: true, date, scores });
}
