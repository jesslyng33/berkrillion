import { NextResponse } from "next/server";
import { playablePrompt } from "@/lib/daily/serve";
import { crowdFor } from "@/lib/game/resolver";

/**
 * GET ?date=YYYY-MM-DD&promptId=…: what a round shows once it's over: the "what others said" bars and the prompt's
 * 1 in a Berkrillion answers. Just these few names, never the whole list.
 */
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const prompt = playablePrompt(params.get("date") ?? "", params.get("promptId") ?? "");
  if (!prompt) return NextResponse.json({ error: "No such prompt." }, { status: 404 });
  const gems = prompt.entities.filter((e) => e.pts === 100).map(({ name, note }) => ({ name, note }));
  return NextResponse.json({ bars: crowdFor(prompt), gems });
}
