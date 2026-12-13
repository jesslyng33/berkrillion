import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/leaderboard/server";

/**
 * POST /api/feedback { message, name? }: saves a player's feedback to the feedback table.
 * Only the server can write the table (no policies), so this is the one way in.
 */
const FEEDBACK_MAX = 2000;

const Body = z.object({
  message: z.string().trim().min(1).max(FEEDBACK_MAX),
  name: z.string().trim().max(20).optional(),
});

const PER_MINUTE = 3;
const hits = new Map<string, number[]>();

/** A few messages a minute per visitor, so nobody can flood the table. Per server instance. */
function allowed(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= PER_MINUTE) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Write a message first (up to 2000 characters)." }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) return NextResponse.json({ ok: false, error: "Too many messages. Try again in a minute." }, { status: 429 });
  const db = supabaseServer();
  if (!db) return NextResponse.json({ ok: false, error: "Feedback isn't set up yet." }, { status: 503 });
  const { error } = await db.from("feedback").insert({ message: parsed.data.message, player_name: parsed.data.name || null });
  if (error) {
    console.warn("[berkrillion] feedback insert failed:", error.message);
    return NextResponse.json({ ok: false, error: "Couldn't send that. Try again later." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
