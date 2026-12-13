import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { standingLines } from "@/components/game/ScoreBits";
import { TOWER_FT } from "@/lib/game/resolver";
import { loadShareCard, siteUrl } from "@/lib/leaderboard/share";

/** A shared score: /s/<id>. Shows the score card (not the answers, so it doesn't spoil the day) and a Play button. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const card = await loadShareCard((await params).id);
  if (!card) return { title: "BERKRILLION" };
  const title = `${card.run.name} scored ${card.run.score} on BERKRILLION #${card.day}`;
  const description = card.standing
    ? `Better than ${card.standing.betterThan}% of today's players · ${card.run.feet} ft up the Campanile. Can you climb higher?`
    : `${card.run.feet} ft up the Campanile. Can you climb higher?`;
  return {
    metadataBase: siteUrl(),
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharePage({ params }: Params) {
  const card = await loadShareCard((await params).id);
  if (!card) notFound();
  const { run, day, dateLabel, ranked, standing } = card;
  const lines = standingLines(standing, ranked, day);

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col items-center gap-5">
        <p
          className="font-display text-5xl font-black leading-none tracking-tight text-gold"
          style={{ WebkitTextStroke: "2px #18181b", textShadow: "4px 4px 0 #18181b", paintOrder: "stroke fill" }}
        >
          BERKRILLION
        </p>

        <div className="card w-full overflow-hidden">
          <div className="border-b-2 border-ink bg-gold px-5 py-3 text-[#18181B]">
            <p className="font-display text-xl font-black leading-tight">
              {standing ? (
                <>
                  Better than <span className="text-crimson">{standing.betterThan}%</span> of today&apos;s players
                </>
              ) : (
                lines.head
              )}
            </p>
            {lines.sub && <p className="font-mono text-[11px] font-bold uppercase tracking-wider opacity-80">{lines.sub}</p>}
          </div>
          <div className="px-5 py-4">
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              {run.name} · #{day} · {dateLabel}
              {ranked ? "" : " · replay"}
            </p>
            <div className="mt-1 flex items-end justify-between gap-3">
              <p className="font-display text-5xl font-black leading-none">
                {run.score}
                <span className="ml-1.5 font-mono text-base font-bold text-muted">pts</span>
              </p>
              <p className="pb-1 font-mono text-sm font-bold">
                {run.feet} <span className="text-muted">/ {TOWER_FT} ft</span>
              </p>
            </div>
          </div>
        </div>

        <Link href="/" className="btn btn-gold w-full py-4 text-lg">
          Play today&apos;s BERKRILLION
        </Link>
        <p className="text-center text-xs font-semibold text-muted">7 prompts · 25 seconds each · new every Pacific midnight</p>
      </div>
    </main>
  );
}
