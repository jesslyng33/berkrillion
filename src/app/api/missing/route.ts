import { NextResponse } from "next/server";
import { z } from "zod";
import { ContentUnavailableError, dayPrompts } from "@/lib/content/server";
import { judgeGuess } from "@/lib/game/judge";
import { liveKey } from "@/lib/game/live";
import { prettyName } from "@/lib/game/resolver";
import { clientIp, createRateLimiter } from "@/lib/http/rateLimit";
import { readRun } from "@/lib/leaderboard/runs";
import { supabaseServer } from "@/lib/leaderboard/server";

/**
 * POST /api/missing { run, promptId, answer }: a player says an answer is missing from a prompt's list.
 * → { status: "listed", name } when it's already on the list (or a typo of something that is), nothing saved;
 *   { status: "reported" } once it's counted in the missing_answers table.
 * Only for a prompt in a saved climb (the same gate as /api/answers), so the table only holds real prompts.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sfo1";

const Body = z.object({ run: z.string().max(40), promptId: z.string().max(120), answer: z.string().trim().min(1).max(80) });

/** A few reports a minute per visitor: enough for a real player, not for padding the counts. */
const reportAllowed = createRateLimiter(10);

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type an answer first (up to 80 characters)." }, { status: 400 });
  const db = supabaseServer();
  if (!db) return NextResponse.json({ error: "Reports aren't set up yet." }, { status: 503 });
  if (!reportAllowed(clientIp(req))) return NextResponse.json({ error: "Too many reports. Try again in a minute." }, { status: 429 });

  const { run: runId, promptId, answer } = body.data;
  const run = await readRun(db, runId);
  if (!run) return NextResponse.json({ error: "Unknown run." }, { status: 404 });
  let prompts;
  try {
    prompts = await dayPrompts(run.date);
  } catch (err) {
    if (!(err instanceof ContentUnavailableError)) console.warn(`[berkrillion] could not load ${run.date}'s prompts: ${(err as Error).message}`);
    return NextResponse.json({ error: "Couldn't check that right now. Try again later." }, { status: 503 });
  }
  const prompt = prompts.find((p) => p.id === promptId);
  if (!prompt) return NextResponse.json({ error: "That prompt isn't in this run." }, { status: 404 });

  // Already on the list, or close enough that the game would have suggested it: point there instead of saving.
  const judged = judgeGuess(prompt, answer);
  if (judged.kind !== "miss") return NextResponse.json({ status: "listed", name: prettyName(judged.entity.name) });

  const key = liveKey(answer);
  if (!key) return NextResponse.json({ error: "Type an answer first (up to 80 characters)." }, { status: 400 });
  const { error } = await db.rpc("report_missing_answer", { p_prompt_id: promptId, p_answer_key: key, p_answer: answer });
  if (error) {
    console.warn(`[berkrillion] missing-answer report failed: ${error.message}`);
    return NextResponse.json({ error: "Couldn't send that. Try again later." }, { status: 502 });
  }
  return NextResponse.json({ status: "reported" });
}
