import { NextResponse } from "next/server";
import { z } from "zod";
import { playablePrompt } from "@/lib/daily/serve";
import { judgeGuess } from "@/lib/game/judge";

/**
 * POST { date, promptId, answer }: checks one guess against the answer list, here on the server, so the list never
 * reaches the browser. Answers:
 * - { kind: "match", entity: { name, pts, note } }  on the list: score it.
 * - { kind: "suggest", name }                       close to an answer: "Did you mean <name>?"
 * - { kind: "miss" }                                nothing close (a live prompt may then try /api/check).
 */
export const dynamic = "force-dynamic";

const Body = z.object({ date: z.string().max(10), promptId: z.string().max(120), answer: z.string().max(80) });

const PER_MINUTE = 120;
const hits = new Map<string, number[]>();

/** Plenty for real play; stops a script from trying thousands of names a minute. Per server instance. */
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
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { date, promptId, answer } = parsed.data;
  const prompt = playablePrompt(date, promptId);
  if (!prompt) return NextResponse.json({ error: "No such prompt." }, { status: 404 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) return NextResponse.json({ error: "Too many guesses. Slow down." }, { status: 429 });

  const verdict = judgeGuess(prompt, answer);
  if (verdict.kind === "match") {
    const { name, pts, note } = verdict.entity;
    return NextResponse.json({ kind: "match", entity: { name, pts, note } });
  }
  if (verdict.kind === "suggest") return NextResponse.json({ kind: "suggest", name: verdict.entity.name });
  return NextResponse.json({ kind: "miss" });
}
