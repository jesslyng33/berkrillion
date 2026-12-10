"use client";

import { animate, motion } from "framer-motion";
import { Check, Copy, Home, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Prompt } from "@/data/schema";
import { BADGES, divisionFor } from "@/lib/ranked";
import { missedGem, tierInfo, type RoundResult } from "@/lib/resolver";
import { fanfare } from "@/lib/sound";
import type { RunSummary } from "@/store/useGameStore";
import { reachedLandmark } from "./ElevationRail";
import { DivisionEmblem, fmt } from "./ui";

interface Props {
  heading: string;
  /** First line of the share text, e.g. "BERKRILLION #42". */
  shareTitle: string;
  summary: RunSummary;
  results: RoundResult[];
  prompts: Prompt[];
  ghostHandle?: string;
  onHome: () => void;
  onAgain?: () => void;
  againLabel?: string;
}

export function buildShareText(shareTitle: string, summary: RunSummary, results: RoundResult[]): string {
  const div = divisionFor(summary.mmrAfter);
  const arrow = summary.delta >= 0 ? "▲ +" : "▼ −";
  const rank = summary.ranked
    ? `Rank: ${div.name} (${fmt(summary.mmrAfter)} MMR ${arrow}${Math.abs(summary.delta)})`
    : `Rank: ${div.name} (${fmt(summary.mmrAfter)} MMR · unranked run)`;
  return [
    `${shareTitle} · ${fmt(summary.score)} pts (${fmt(summary.feet)} ft 🏔️)`,
    rank,
    results.map((r) => tierInfo(r.tier).emoji).join(" "),
    "berkrillion.app",
  ].join("\n");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function CountUp({ from, to }: { from: number; to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const controls = animate(from, to, {
      duration: 1.1,
      ease: "easeOut",
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = fmt(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [from, to]);
  return <span ref={ref}>{fmt(from)}</span>;
}

export default function ResultsReceipt({ heading, shareTitle, summary, results, prompts, ghostHandle, onHome, onAgain, againLabel }: Props) {
  const [copied, setCopied] = useState(false);
  const div = divisionFor(summary.mmrAfter);
  const best = [...results].sort((a, b) => b.tier - a.tier || b.total - a.total)[0];
  const share = buildShareText(shareTitle, summary, results);
  const copyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fanfare();
    copyRef.current?.focus({ preventScroll: true });
  }, []);

  const onCopy = async () => {
    if (await copyText(share)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4" aria-label="Run summary">
      <motion.div
        style={{ filter: "drop-shadow(4px 4px 0 var(--shadow))" }}
        initial={{ y: -40, opacity: 0, rotate: -1.5 }}
        animate={{ y: 0, opacity: 1, rotate: -0.6 }}
        transition={{ type: "spring", stiffness: 160, damping: 17 }}
      >
       <div className="receipt px-5 pb-7 pt-6 text-[13px] leading-relaxed">
        <div className="text-center">
          <p className="font-display text-2xl font-black tracking-tight">BERKRILLION</p>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em]">{heading}</p>
          <p className="text-[10px]">CASH ONLY · NO SUBSTITUTIONS · GO BEARS</p>
        </div>

        <div className="receipt-rule my-3" />
        <ul className="grid gap-2">
          {results.map((r, i) => {
            const gem = r.tier < 100 ? missedGem(prompts[i], r.entityName) : null;
            return (
              <li key={r.promptId}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-bold">
                    {tierInfo(r.tier).emoji} {r.entityName ?? (r.timedOut ? "(time expired)" : r.answer || "(blank)")}
                  </span>
                  <span className="shrink-0 font-bold">{r.total}</span>
                </div>
                <p className="truncate pl-6 text-[10.5px] opacity-70">
                  {r.tier > 0 ? `${r.tier} × ${r.mult.toFixed(2)} ${r.bonusLabel}` : tierInfo(0).label}
                  {r.ghost && ` · rival ${r.ghost.total}`}
                </p>
                {gem && <p className="truncate pl-6 text-[10.5px] opacity-70">missed ✨ {gem.name}</p>}
              </li>
            );
          })}
        </ul>

        <div className="receipt-rule my-3" />
        <div className="flex items-baseline justify-between text-base font-extrabold">
          <span>TOTAL</span>
          <span>{fmt(summary.score)} PTS</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span>PEAK ELEVATION</span>
          <span>{fmt(summary.feet)} FT</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="shrink-0">REACHED</span>
          <span className="truncate text-right">{reachedLandmark(summary.feet).short}</span>
        </div>
        {summary.ghostScore !== null && (
          <div className="flex items-baseline justify-between gap-2 font-bold">
            <span className="truncate">VS {ghostHandle}</span>
            <span className="shrink-0">
              {summary.ghostScore} · {summary.outcome?.toUpperCase()}
            </span>
          </div>
        )}

        <div className="receipt-rule my-3" />
        <p className="text-[10px] font-bold uppercase tracking-[0.2em]">The Catch</p>
        {best && best.tier > 0 ? (
          <p className="font-bold">
            {tierInfo(best.tier).emoji} {best.entityName} <span className="font-normal">({best.total} pts)</span>
            {best.note && <span className="block text-[11px] font-normal leading-snug opacity-75">{best.note}</span>}
          </p>
        ) : (
          <p>Nothing landed this run. The hills will still be there tomorrow.</p>
        )}

        <div className="receipt-rule my-3" />
        <div className="flex items-center gap-3">
          <DivisionEmblem id={div.id} size={46} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{div.name}</p>
            <p>
              <CountUp from={summary.mmrBefore} to={summary.mmrAfter} /> MMR{" "}
              {summary.ranked ? (
                <motion.span
                  className="font-extrabold"
                  style={{ color: summary.delta >= 0 ? "#2E6F40" : "#D9381E" }}
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.9, type: "spring", stiffness: 400, damping: 14 }}
                >
                  {summary.delta >= 0 ? "▲ +" : "▼ −"}
                  {Math.abs(summary.delta)} LP
                </motion.span>
              ) : (
                <span className="opacity-70">· unranked</span>
              )}
            </p>
            {summary.promoted && <p className="font-extrabold">★ PROMOTED ★</p>}
            {summary.demoted && <p className="font-bold">Dropped a division.</p>}
          </div>
        </div>
        {summary.newBadges.length > 0 && (
          <p className="mt-2 text-[11px]">
            NEW BADGE{summary.newBadges.length > 1 ? "S" : ""}:{" "}
            {summary.newBadges
              .map((id) => BADGES.find((b) => b.id === id))
              .filter((b) => b !== undefined)
              .map((b) => `${b.emoji} ${b.name}`)
              .join(", ")}
          </p>
        )}

        <div className="receipt-rule my-3" />
        <pre className="whitespace-pre-wrap break-words rounded border border-dashed border-[#18181b] p-2 text-[11px] leading-snug">{share}</pre>
        <p className="mt-3 text-center text-[10px]">THANK YOU · COME BACK AT PACIFIC MIDNIGHT</p>
       </div>
      </motion.div>

      <div className="flex flex-wrap justify-center gap-3">
        <button ref={copyRef} className="btn btn-gold" onClick={onCopy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy share text"}
        </button>
        {onAgain && (
          <button className="btn" onClick={onAgain}>
            <RotateCcw size={16} /> {againLabel ?? "Again"}
          </button>
        )}
        <button className="btn" onClick={onHome}>
          <Home size={16} /> Home
        </button>
      </div>
      <span className="sr-only" role="status">
        {copied ? "Share text copied to clipboard" : ""}
      </span>
    </section>
  );
}
