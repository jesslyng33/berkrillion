import type { Standing } from "@/lib/leaderboard/client";

/** Pieces shared by the results card and the share page. No hooks, so server pages can use them too. */

/** "Better than 18% of today's players": the strip across the top of a score card. Shows a placeholder while loading. */
export function StandingBanner({
  standing,
  ranked,
  dayNumber,
  loading,
}: {
  standing: Standing | null;
  ranked: boolean;
  dayNumber: number;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="border-b-2 border-ink bg-canvas px-5 py-3" aria-busy="true">
        <div className="h-6 w-40 animate-pulse rounded bg-line" />
        <div className="mt-1.5 h-3 w-56 animate-pulse rounded bg-line/70" />
      </div>
    );
  }
  const lines = standingLines(standing, ranked, dayNumber);
  return (
    <div className="border-b-2 border-ink bg-gold px-5 py-3 text-[#18181B]" role="status">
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
  );
}

export function standingLines(standing: Standing | null, ranked: boolean, dayNumber: number): { head: string; sub: string | null } {
  if (!standing) {
    return ranked
      ? { head: "One of today's first climbers", sub: "Your percentile shows once more people play" }
      : { head: `Replay of Day #${dayNumber}`, sub: "Not enough ranked climbers to compare yet" };
  }
  return { head: `Better than ${standing.betterThan}% of today's players`, sub: null };
}
