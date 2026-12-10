import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { BERKELEY_PROMPTS } from "@/data/berkeleyPrompts";
import { judge, judgeAvailable } from "@/lib/aiJudge";

/**
 * AI judge for guesses that aren't in the answer bank (see src/lib/aiJudge.ts).
 * GET  → { available }: whether the game should ask at all.
 * POST { promptId, answer } → { available, ruling | null }. The prompt text comes from the server's
 *      own data, never from the browser.
 * With no ANTHROPIC_API_KEY, misses stay misses and the game is fully local.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  promptId: z.string().min(1).max(120),
  answer: z.string().min(1).max(80),
});

/* Small per-visitor limit so nobody can run up the API bill. Per server instance; enough for a class-sized game. */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();
function overLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

export async function GET() {
  return NextResponse.json({ available: judgeAvailable() });
}

export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const body = BodySchema.safeParse(json);
  if (!body.success) return NextResponse.json({ error: "Expected { promptId, answer }." }, { status: 400 });

  const prompt = BERKELEY_PROMPTS.find((p) => p.id === body.data.promptId);
  if (!prompt) return NextResponse.json({ error: "Unknown prompt." }, { status: 404 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (overLimit(ip)) return NextResponse.json({ available: true, ruling: null, reason: "slow_down" }, { status: 429 });

  try {
    const ruling = await judge(prompt, body.data.answer.trim());
    return NextResponse.json({ available: judgeAvailable(), ruling });
  } catch (err) {
    // Any failure just means "not accepted"; the round is never blocked.
    let reason = "judge_error";
    if (err instanceof Anthropic.RateLimitError) reason = "rate_limited";
    else if (err instanceof Anthropic.AuthenticationError) reason = "bad_api_key";
    else if (err instanceof Anthropic.APIConnectionError) reason = "network";
    else if (err instanceof Anthropic.APIError) reason = `api_${err.status ?? "error"}`;
    console.warn(`[berkrillion] AI judge unavailable: ${reason}`, err instanceof Error ? err.message : err);
    return NextResponse.json({ available: true, ruling: null, reason });
  }
}
