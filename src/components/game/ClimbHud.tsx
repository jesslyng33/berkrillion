"use client";

import { animate, useReducedMotion } from "framer-motion";
import { Menu } from "lucide-react";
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
  /** Renders a settings button right next to the Climbed box, in the same flex row, so it's never left to clash with it at any screen size. */
  onSettings?: () => void;
}

const BOX = "rounded-lg border-2 border-ink bg-surface px-3 py-1.5 sm:px-4 sm:py-2";
const SHADOW = { boxShadow: "3px 3px 0 var(--shadow)" };

/** Top bar of the climb screen: feet climbed on the left, prompt progress in the middle, score on the right. */
export default function ClimbHud({ climbedFt, towerFt, score, round, rounds, tiers, onSettings }: Props) {
  const shown = Math.min(round + 1, rounds);
  const shownFt = useCountUp(climbedFt);
  const shownScore = useCountUp(score);
  const hudRef = useCssHeight("--hud-h");
  return (
    <div ref={hudRef} className="hud vv-top pointer-events-none fixed inset-x-0 z-20 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="flex items-start justify-between gap-1.5 sm:gap-3">
        {/* A real flex row (not independently-positioned elements) so the settings button sits right next to
            the Climbed box and the two can never overlap, at any screen size. */}
        <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
          {onSettings && (
            <button className="hud-settings btn btn-icon pointer-events-auto shrink-0" onClick={onSettings} aria-label="Settings">
              <Menu size={18} />
            </button>
          )}
          <div className={`hud-box ${BOX} min-w-0 shrink-0 sm:min-w-[130px]`} style={SHADOW}>
            <p className="hud-label font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Climbed</p>
            <p className="hud-value font-mono text-2xl font-extrabold leading-none sm:text-3xl">
              {shownFt}
              <span className="ml-1 text-sm text-muted">ft</span>
            </p>
            <div className="hud-bar mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-gold transition-[width] duration-700" style={{ width: `${(climbedFt / towerFt) * 100}%` }} />
            </div>
          </div>
        </div>

        {/* A real flex-1 middle column (not absolutely centered) so it shrinks into whatever room is actually
            left between the two side clusters instead of overlapping them on a narrow phone. */}
        <div className="flex min-w-0 flex-1 flex-col items-center pt-1">
          <ol className="flex flex-wrap justify-center gap-0.5 sm:gap-1.5" aria-label={`Prompt ${shown} of ${rounds}`}>
            {Array.from({ length: rounds }, (_, i) => {
              // The prompt you're on stays pulsing red through its result screen too, until you press Climb.
              const isCurrent = i === round;
              const done = i < tiers.length && !isCurrent;
              // finished = its tier's color (a krillion shimmers), current = pulsing red, upcoming = empty
              const tier = done ? tiers[i] : null;
              return (
                <li
                  key={i}
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2 border-ink font-mono text-[9px] font-bold sm:h-6 sm:w-6 sm:text-xs ${isCurrent ? "animate-[pulse_1s_cubic-bezier(0.4,0,0.6,1)_infinite] bg-crimson text-white" : done ? "" : "bg-surface text-muted"} ${tier === 100 ? "pip-shimmer" : ""}`}
                  style={{
                    boxShadow: isCurrent ? "2px 2px 0 var(--shadow)" : undefined,
                    background: tier !== null ? tierInfo(tier).color : undefined,
                    color: tier !== null ? tierInfo(tier).ink : undefined,
                  }}
                  title={tier !== null ? tierInfo(tier).label : undefined}
                >
                  {i + 1}
                </li>
              );
            })}
          </ol>
          <p className="hud-pill mt-1.5 rounded-md border-2 border-ink bg-surface px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest" style={SHADOW}>
            Prompt {shown} of {rounds}
          </p>
        </div>

        <div className={`hud-box ${BOX} min-w-0 shrink-0 text-right sm:min-w-[130px]`} style={SHADOW}>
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
