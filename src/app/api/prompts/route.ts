import { NextResponse } from "next/server";
import { playablePrompts, servedPrompt } from "@/lib/daily/serve";

/** GET ?date=YYYY-MM-DD: that day's prompts, without their answers. 404 for a day that can't be played yet. */
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const date = new URL(req.url).searchParams.get("date") ?? "";
  const prompts = playablePrompts(date);
  if (!prompts) return NextResponse.json({ error: "No puzzle for that day." }, { status: 404 });
  return NextResponse.json({ prompts: prompts.map(servedPrompt) });
}
