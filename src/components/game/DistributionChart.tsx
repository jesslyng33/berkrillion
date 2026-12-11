"use client";

import { useState } from "react";
import { histogram, type Board } from "@/lib/leaderboard/distribution";

const W = 400;
const H = 96;
const LABEL_H = 16; // room above the bars for the "You" tag
const GAP = 2;

/**
 * Histogram of everyone's scores that day, with the bar your score falls in highlighted.
 * Hover (or tap) a bar for its range and count. Says so on the chart when it includes simulated players.
 */
export default function DistributionChart({ board, score }: { board: Board; score: number }) {
  const { bins, max } = histogram(board.scores, score);
  const [hover, setHover] = useState<number | null>(null);
  const bw = W / bins.length;
  const plotH = H - LABEL_H;
  const mine = bins.findIndex((b) => b.mine);
  const shown = hover ?? mine;
  const b = bins[shown];
  const players = (n: number) => `${n.toLocaleString("en-US")} player${n === 1 ? "" : "s"}`;

  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-muted">
        <span>Where you stand</span>
        <span>{players(board.scores.length)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-none"
        role="img"
        aria-label={`Score distribution. Your ${score} points falls in the ${b.from}–${b.to - 1} range with ${players(b.count)}.`}
        onPointerLeave={() => setHover(null)}
      >
        {bins.map((bin, i) => {
          const h = bin.count === 0 ? 0 : Math.max(3, (bin.count / max) * (plotH - 2));
          const x = i * bw + GAP / 2;
          const y = H - h;
          const w = Math.max(1, bw - GAP);
          const r = Math.min(4, w / 2, h);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              {/* hit target: the full column, bigger than the bar */}
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${H} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${H} Z`}
                  fill={bin.mine ? "var(--gold)" : "var(--mist)"}
                  opacity={bin.mine ? 1 : hover === i ? 0.75 : 0.4}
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
        <span className="text-ink">
          {b.from}–{b.to - 1} pts · {players(b.count)}
          {hover === null || hover === mine ? " · you" : ""}
        </span>
        <span>{bins[bins.length - 1].to - 1}</span>
      </div>
      {board.simulated && (
        <p className="mt-1 text-[10px] font-semibold text-muted">
          Includes simulated players until {board.real === 0 ? "people" : "more people"} play ({board.real} real so far).
        </p>
      )}
    </figure>
  );
}
