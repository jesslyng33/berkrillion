import { NextResponse } from "next/server";
import { pacificDateKey } from "@/lib/daily/calendar";
import { firstFindsFor } from "@/lib/leaderboard/firstFinds";
import { supabaseServer } from "@/lib/leaderboard/server";

/**
 * GET /api/finds?date=YYYY-MM-DD → { available, date, finds }: for each prompt whose 100-point answer
 * has been found that day, the name of the first player to find it. Never returns the answers themselves.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false, finds: {} });
  const asked = new URL(req.url).searchParams.get("date");
  const date = asked && DATE_RE.test(asked) ? asked : pacificDateKey();
  const finds = await firstFindsFor(db, date);
  if (!finds) return NextResponse.json({ available: true, date, finds: {}, error: "Could not load finds." }, { status: 502 });
  return NextResponse.json({ available: true, date, finds });
}
