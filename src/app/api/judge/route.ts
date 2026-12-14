import { NextResponse } from "next/server";
import { z } from "zod";
import type { Entity, Prompt } from "@/data/schema";
import { ContentUnavailableError, dayPrompts } from "@/lib/content/server";
import { judgeGuess } from "@/lib/game/judge";
import { liveCheckOf, livePts } from "@/lib/game/live";
import { liveVerdict } from "@/lib/game/liveCheck.server";
import { prettyName } from "@/lib/game/resolver";
import type { Verdict } from "@/lib/game/verdict";
import { clientIp, createRateLimiter } from "@/lib/http/rateLimit";
import { replayableDate } from "@/lib/leaderboard/scoring";
import { sameAnswerCount } from "@/lib/leaderboard/sameAnswer";
import { supabaseServer } from "@/lib/leaderboard/server";

/**
 * POST { date, promptId, answer } → Verdict: judges one guess against that day's answer list, which never leaves the
 * server. A miss on a place or people prompt also gets a live check (src/lib/game/liveCheck.server.ts).
 * The score itself is worked out again when the climb is saved (/api/runs), so this only drives the game screen.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sfo1";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const Body = z.object({
  date: z.string().regex(DATE_RE),
  promptId: z.string().max(120),
  answer: z.string().max(80),
  /** The player's browser id, so the "others answered this too" count leaves them out. Optional. */
  playerId: z.uuid().optional(),
});

/**
 * Per IP, and a whole dorm or lecture hall on campus wifi can share one IP, so this is high: it only stops a runaway
 * script. Real players never get near it. Scripted cheating is the fair-play filter's job (src/lib/leaderboard/fairPlay.ts),
 * and the paid Google lookups have their own, much lower limit (src/lib/game/liveCheck.server.ts).
 */
const GUESSES_PER_MINUTE = 300;
const guessAllowed = createRateLimiter(GUESSES_PER_MINUTE);

const matchOf = (e: Pick<Entity, "name" | "pts" | "note">, via: "bank" | "live"): Verdict => ({ kind: "match", name: e.name, pts: e.pts, note: e.note, via });

async function judge(prompt: Prompt, answer: string, ip: string): Promise<Verdict> {
  const local = judgeGuess(prompt, answer);
  if (local.kind === "match") return matchOf(local.entity, "bank");
  if (local.kind === "suggest") return { kind: "suggest", name: local.entity.name };
  const check = liveCheckOf(prompt);
  if (!check) return { kind: "miss" };
  const live = await liveVerdict(prompt, answer, ip);
  if ("verdict" in live && live.verdict === "bank") {
    const entity = prompt.entities.find((e) => e.name === live.entityName);
    if (entity) return matchOf(entity, "bank");
  }
  if ("verdict" in live && live.verdict === "live") {
    return matchOf({ name: live.name?.trim() || prettyName(answer), pts: livePts(check), note: "" }, "live");
  }
  return { kind: "miss" };
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!guessAllowed(ip)) return NextResponse.json({ error: "Slow down." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { date, promptId, answer, playerId } = parsed.data;
  if (!replayableDate(date)) return NextResponse.json({ error: "No puzzle for that day." }, { status: 404 });

  let prompts: Prompt[];
  try {
    prompts = await dayPrompts(date);
  } catch (err) {
    if (!(err instanceof ContentUnavailableError)) console.warn(`[berkrillion] could not load ${date}: ${(err as Error).message}`);
    return NextResponse.json({ error: "Could not check that right now." }, { status: 503 });
  }
  // Only that day's prompts: a request can't probe another day's answers by naming its prompt.
  const prompt = prompts.find((p) => p.id === promptId);
  if (!prompt) return NextResponse.json({ error: "That prompt isn't in this puzzle." }, { status: 404 });
  if (!answer.trim()) return NextResponse.json({ kind: "miss" } satisfies Verdict);
  const verdict = await judge(prompt, answer, ip);
  if (verdict.kind !== "match") return NextResponse.json(verdict);
  // Only for a real match: the count can't be used to test whether a made-up answer is on the list.
  const others = await sameAnswerCount(supabaseServer(), { date, promptId, name: verdict.name, playerId: playerId ?? null });
  return NextResponse.json({ ...verdict, others } satisfies Verdict);
}
