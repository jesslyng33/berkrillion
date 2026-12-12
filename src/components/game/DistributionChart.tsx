"use client";

import { histogram, type Board } from "@/lib/leaderboard/distribution";

const W = 400;
const H = 96;
const LABEL_H = 16; // room above the bars for the "You" tag
const GAP = 2;

/** Histogram of everyone's scores that day, with the bar your score falls in highlighted. */
export default function DistributionChart({ board, score }: { board: Board; score: number }) {
  const { bins, max } = histogram(board.scores, score);
  const bw = W / bins.length;
  const plotH = H - LABEL_H;
  const mine = bins.find((b) => b.mine);
  const players = (n: number) => `${n.toLocaleString("en-US")} player${n === 1 ? "" : "s"}`;

  return (
    <figure className="m-0">
      <figcaption className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Where you stand</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={
          mine
            ? `Score distribution. Your ${score} points falls in the ${mine.from}–${mine.to - 1} range with ${players(mine.count)}.`
            : `Score distribution. Your score is ${score} points.`
        }
      >
        {bins.map((bin, i) => {
          const h = bin.count === 0 ? 0 : Math.max(3, (bin.count / max) * (plotH - 2));
          const x = i * bw + GAP / 2;
          const y = H - h;
          const w = Math.max(1, bw - GAP);
          const r = Math.min(4, w / 2, h);
          return (
            <g key={i}>
              {h > 0 && (
                <path
                  d={`M${x},${H} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${H} Z`}
                  fill={bin.mine ? "var(--gold)" : "var(--mist)"}
                  opacity={bin.mine ? 1 : 0.4}
                  stroke={bin.mine ? "var(--ink)" : "none"}
                  strokeWidth={bin.mine ? 1.5 : 0}
                />
              )}
              {bin.mine && (
                <text x={x + w / 2} y={Math.max(10, y - 4)} textAnchor="middle" className="fill-ink font-mono text-[10px] font-extrabold">
                  YOU
                </text>
              )}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--ink)" strokeOpacity={0.35} />
      </svg>
      <div className="mt-1 flex items-baseline justify-between font-mono text-[10px] font-semibold text-muted">
        <span>0</span>
        <span>{bins[bins.length - 1].to - 1}</span>
      </div>
    </figure>
  );
}
