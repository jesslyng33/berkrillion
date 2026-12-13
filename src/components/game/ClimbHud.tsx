"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { fmt } from "@/components/ui";
import { tierInfo } from "@/lib/game/resolver";
import { useCssHeight } from "@/lib/viewportLayout";

interface Props {
  /** Feet climbed up the real 307 ft tower. */
  climbedFt: number;
  towerFt: number;
  score: number;
  /** Index of the prompt being played (0-based). */
  round: number;
  rounds: number;
  /** Tier of each finished prompt, in order. */
  tiers: number[];
}

const BOX = "rounded-lg border-2 border-ink bg-surface px-3 py-1.5 sm:px-4 sm:py-2";
const SHADOW = { boxShadow: "3px 3px 0 var(--shadow)" };

/** Top bar of the climb screen: feet climbed on the left, prompt progress in the middle, score on the right. */
export default function ClimbHud({ climbedFt, towerFt, score, round, rounds, tiers }: Props) {
  const shown = Math.min(round + 1, rounds);
  const shownFt = useCountUp(climbedFt);
  const shownScore = useCountUp(score);
  const hudRef = useCssHeight("--hud-h");
  return (
    <div ref={hudRef} className="hud vv-top pointer-events-none fixed inset-x-0 z-20 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="mx-auto flex max-w-3xl items-start justify-between gap-2 sm:gap-3">
        <div className={`hud-box ${BOX} min-w-[84px] sm:min-w-[130px]`} style={SHADOW}>
          <p className="hud-label font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Climbed</p>
          <p className="hud-value font-mono text-2xl font-extrabold leading-none sm:text-3xl">
            {shownFt}
            <span className="ml-1 text-sm text-muted">ft</span>
          </p>
          <div className="hud-bar mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-gold transition-[width] duration-700" style={{ width: `${(climbedFt / towerFt) * 100}%` }} />
          </div>
        </div>

        <div className="flex flex-col items-center pt-1">
          <ol className="flex gap-1 sm:gap-1.5" aria-label={`Prompt ${shown} of ${rounds}`}>
            {Array.from({ length: rounds }, (_, i) => {
              // The prompt you're on stays pulsing red through its result screen too, until you press Climb.
              const isCurrent = i === round;
              const done = i < tiers.length && !isCurrent;
              // finished = its tier's color (a krillion shimmers), current = pulsing red, upcoming = empty
              const tier = done ? tiers[i] : null;
              return (
                <li
                  key={i}
                  className={`h-3.5 w-3.5 rounded-[3px] border-2 border-ink sm:h-5 sm:w-5 ${isCurrent ? "animate-[pulse_1s_cubic-bezier(0.4,0,0.6,1)_infinite] bg-crimson" : done ? "" : "bg-surface"} ${tier === 100 ? "pip-shimmer" : ""}`}
                  style={{
                    boxShadow: isCurrent ? "2px 2px 0 var(--shadow)" : undefined,
                    background: tier !== null ? tierInfo(tier).color : undefined,
                  }}
                  title={tier !== null ? tierInfo(tier).label : undefined}
                />
              );
            })}
          </ol>
          <p className="hud-pill mt-1.5 rounded-md border-2 border-ink bg-surface px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest" style={SHADOW}>
            Prompt {shown} of {rounds}
          </p>
        </div>

        <div className={`hud-box ${BOX} min-w-[84px] text-right sm:min-w-[130px]`} style={SHADOW}>
          <p className="hud-label font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Score</p>
          <p className="hud-value font-mono text-2xl font-extrabold leading-none text-crimson sm:text-3xl">{fmt(shownScore)}</p>
        </div>
      </div>
    </div>
  );
}

/** Rolls a number up to its new value over ~0.6s instead of jumping. */
function useCountUp(value: number): number {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || value <= from.current) {
      from.current = value;
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, {
      duration: 0.6,
      ease: "easeOut",
      onUpdate: (v) => setShown(Math.round(v)),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return shown;
}
