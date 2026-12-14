import { NextResponse } from "next/server";
import { ContentUnavailableError, dayPrompts } from "@/lib/content/server";
import { supabaseServer } from "@/lib/leaderboard/server";
import { clientIp, createRateLimiter } from "@/lib/http/rateLimit";
import { readRun } from "@/lib/leaderboard/runs";

/**
 * GET /api/answers?run=<share id>&prompt=<prompt id> → every answer on that prompt's list, for the results card.
 *
 * The answer lists never reach the browser during a game. They're released one prompt at a time, and only for a
 * climb that has been saved (a real run id for that day), the same gate as the 100-point answers /api/runs sends.
 * Each answer is [name, points]; only the 100-point ones carry their note.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sfo1";

/** Opening all seven rows is 7 requests: this only stops a script walking every run id. */
const answersAllowed = createRateLimiter(60);

export type AnswerRow = [name: string, pts: number, note?: string];

export async function GET(req: Request) {
  const db = supabaseServer();
  if (!db) return NextResponse.json({ available: false });
  if (!answersAllowed(clientIp(req))) return NextResponse.json({ error: "Slow down." }, { status: 429 });

  const url = new URL(req.url);
  const runId = url.searchParams.get("run") ?? "";
  const promptId = url.searchParams.get("prompt") ?? "";
  const run = await readRun(db, runId);
  if (!run) return NextResponse.json({ error: "Unknown run." }, { status: 404 });

  let prompts;
  try {
    prompts = await dayPrompts(run.date);
  } catch (err) {
    if (!(err instanceof ContentUnavailableError)) console.warn(`[berkrillion] could not load ${run.date}'s prompts: ${(err as Error).message}`);
    return NextResponse.json({ error: "Could not load that day's prompts." }, { status: 503 });
  }
  const prompt = prompts.find((p) => p.id === promptId);
  if (!prompt) return NextResponse.json({ error: "That prompt isn't in this run." }, { status: 404 });

  const answers: AnswerRow[] = [...prompt.entities]
    .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name))
    .map((e) => (e.pts === 100 && e.note ? [e.name, e.pts, e.note] : [e.name, e.pts]));
  return NextResponse.json({ answers }, { headers: { "cache-control": "private, max-age=300" } });
}
