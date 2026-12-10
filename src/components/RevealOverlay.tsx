"use client";

import { motion } from "framer-motion";
import { CornerDownLeft, Ghost } from "lucide-react";
import type { Prompt } from "@/data/schema";
import { crowdFor, feetFor, tierInfo, type RoundResult } from "@/lib/resolver";
import { fmt } from "./ui";

interface Props {
  prompt: Prompt;
  result: RoundResult;
  ghostHandle?: string;
  isLast: boolean;
  /** Auto-advance duration in ms; the bar drains over this time. */
  autoMs: number;
  paused: boolean;
  onPause: (p: boolean) => void;
  onNext: () => void;
}

export default function RevealOverlay({ prompt, result, ghostHandle, isLast, autoMs, paused, onPause, onNext }: Props) {
  const t = tierInfo(result.tier);
  const bars = crowdFor(prompt);
  const maxPct = Math.max(...bars.map((b) => b.pct));
  const bonus = result.total - result.tier;

  return (
    <motion.div
      className="card relative overflow-hidden"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      onMouseEnter={() => onPause(true)}
      onMouseLeave={() => onPause(false)}
      onClick={onNext}
      role="status"
      aria-live="polite"
    >
      {result.tier === 100 && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: "radial-gradient(circle at 22% 30%, #FDB51566, transparent 60%)" }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: [0, 1, 0.5], scale: 1.3 }}
          transition={{ duration: 0.9 }}
        />
      )}
      <div className="relative grid gap-3 p-4 sm:grid-cols-[auto_1fr] sm:gap-5">
        <motion.div
          className="flex w-fit flex-col items-center justify-center rounded-lg border-[3px] border-ink px-4 py-2 text-center"
          style={{ background: t.color, color: t.ink, boxShadow: "4px 4px 0 var(--shadow)" }}
          initial={{ scale: 2.6, rotate: -18, opacity: 0 }}
          animate={{ scale: 1, rotate: -4, opacity: 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 19 }}
        >
          <span className="text-3xl leading-none" aria-hidden>
            {t.emoji}
          </span>
          <span className="mt-1 max-w-[9.5rem] text-[11px] font-black uppercase leading-tight tracking-wider">{t.label}</span>
          <span className="font-mono text-2xl font-extrabold leading-tight">+{result.total}</span>
        </motion.div>

        <div className="min-w-0">
          <p className="font-display text-xl font-black leading-tight">
            {result.entityName ?? (result.timedOut ? "Time expired" : `“${result.answer}”`)}
          </p>
          <p className="mt-1 text-sm font-medium leading-snug text-muted">
            {result.note ??
              (result.timedOut
                ? "The clock hit 0.0 before you locked anything in."
                : "Not on the map for this prompt. Check the hidden gems below.")}
          </p>
          <p className="mt-2 font-mono text-xs font-semibold">
            {result.tier > 0 ? (
              <>
                {result.tier} base
                {bonus > 0 && (
                  <>
                    {" "}
                    + {bonus} <span className="text-moss">{result.bonusLabel}</span>
                  </>
                )}{" "}
                = {result.total} pts · ▲ {fmt(feetFor(result.total))} ft · {result.elapsed.toFixed(1)}s
                {result.viaArbiter && " · arbiter ruling"}
              </>
            ) : (
              <>0 pts · no elevation gained</>
            )}
          </p>
          {result.ghost && ghostHandle && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold">
              <Ghost size={14} aria-hidden />
              <span className="truncate">
                {ghostHandle}: {result.ghost.entityName ?? "whiffed"} ({tierInfo(result.ghost.tier).emoji} {result.ghost.total})
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="relative border-t-2 border-ink px-4 py-3">
        <p className="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-muted">What the crowd guessed</p>
        <ul className="grid gap-1">
          {bars.map((b) => (
            <li key={b.name} className="grid grid-cols-[minmax(0,9.5rem)_1fr_3rem] items-center gap-2 text-xs font-semibold sm:grid-cols-[minmax(0,13rem)_1fr_3rem]">
              <span className="truncate">
                {b.gem && <span aria-hidden>✨ </span>}
                {b.name}
              </span>
              <span className="h-2.5 rounded-sm bg-line/60">
                <motion.span
                  className="block h-full rounded-sm"
                  style={{ background: b.gem ? "var(--gold)" : "var(--mist)" }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(1.5, (b.pct / maxPct) * 100)}%` }}
                  transition={{ duration: 0.5, ease: "easeOut" }}
                />
              </span>
              <span className="text-right font-mono text-[11px] text-muted">{b.pct.toFixed(1)}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[10px] font-medium text-muted">Simulated crowd share. ✨ = hidden 100-point gems.</p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t-2 border-ink px-4 py-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/60">
          <div
            key={paused ? "paused" : "run"}
            className="h-full bg-ink"
            style={paused ? { width: "100%" } : { width: "100%", animation: `drain ${autoMs}ms linear forwards` }}
          />
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold">
          {paused ? "Paused · " : ""}
          {isLast ? "See receipt" : "Next"}
          <span className="kbd">
            <CornerDownLeft size={10} className="inline" /> Enter
          </span>
        </span>
      </div>
      <style>{`@keyframes drain { from { width: 100%; } to { width: 0%; } }`}</style>
    </motion.div>
  );
}
