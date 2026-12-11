import { tierInfo } from "@/lib/game/resolver";
import type { Standing } from "@/lib/leaderboard/client";

/** Pieces shared by the results card and the share page. No hooks, so server pages can use them too. */

const fmt = (n: number): string => n.toLocaleString("en-US");

/** One square per round, in its tier's color. */
export function TierSquares({ tiers, className = "", size = 22 }: { tiers: number[]; className?: string; size?: number }) {
  return (
    <ol className={`flex gap-1.5 ${className}`} aria-label="Round results">
      {tiers.map((tier, i) => {
        const t = tierInfo(tier);
        return (
          <li
            key={i}
            className="rounded-[4px] border-2 border-ink"
            style={{ width: size, height: size, background: t.color }}
            title={`${t.label}: ${tier} pts`}
          />
        );
      })}
    </ol>
  );
}

/** "Top 18% today": the strip across the top of a score card. Shows a placeholder while loading. */
export function StandingBanner({
  standing,
  ranked,
  dayNumber,
  loading,
  realPlayers,
}: {
  standing: Standing | null;
  ranked: boolean;
  dayNumber: number;
  loading: boolean;
  /** Set when the board is filled out with simulated players: how many real ones there are. */
  realPlayers?: number;
}) {
  if (loading) {
    return (
      <div className="border-b-2 border-ink bg-canvas px-5 py-3" aria-busy="true">
        <div className="h-6 w-40 animate-pulse rounded bg-line" />
        <div className="mt-1.5 h-3 w-56 animate-pulse rounded bg-line/70" />
      </div>
    );
  }
  const lines = standingLines(standing, ranked, dayNumber, realPlayers);
  return (
    <div className="border-b-2 border-ink bg-gold px-5 py-3 text-[#18181B]" role="status">
      <p className="font-display text-2xl font-black leading-tight">{lines.head}</p>
      {lines.sub && <p className="font-mono text-[11px] font-bold uppercase tracking-wider opacity-80">{lines.sub}</p>}
    </div>
  );
}

export function standingLines(standing: Standing | null, ranked: boolean, dayNumber: number, realPlayers?: number): { head: string; sub: string | null } {
  if (!standing) {
    return ranked
      ? { head: "One of today's first climbers", sub: "Your percentile shows once more people play" }
      : { head: `Replay of Day #${dayNumber}`, sub: "Not enough ranked climbers to compare yet" };
  }
  if (realPlayers !== undefined) {
    // Simulated players fill out the board: say it's an estimate, never "better than 250 climbers".
    const real = `${fmt(realPlayers)} real player${realPlayers === 1 ? "" : "s"} so far`;
    return { head: ranked ? `About top ${standing.topPct}% today` : `Would rank about top ${standing.topPct}%`, sub: `Estimated · ${real}` };
  }
  const who = `${fmt(standing.total)} climber${standing.total === 1 ? "" : "s"}`;
  return ranked
    ? { head: `Top ${standing.topPct}% today`, sub: `Better than ${standing.betterThan}% of ${who}` }
    : { head: `Would rank top ${standing.topPct}%`, sub: `Against Day #${dayNumber}'s ${who}` };
}
