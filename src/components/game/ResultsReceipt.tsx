"use client";

import { motion } from "framer-motion";
import { Check, Copy, Home, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Prompt } from "@/data/schema";
import { feetFor, tierInfo, TOWER_FT, type RoundResult } from "@/lib/game/resolver";
import { fanfare } from "@/lib/sound";
import type { RunSummary } from "@/store/useGameStore";
import { fmt } from "@/components/ui";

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

export function buildShareText(shareTitle: string, summary: RunSummary): string {
  return [shareTitle, `${fmt(summary.score)} pts · ${fmt(feetFor(summary.score))} ft up the Campanile`, "berkrillion.app"].join("\n");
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

export default function ResultsReceipt({ heading, shareTitle, summary, results, prompts, ghostHandle, onHome, onAgain, againLabel }: Props) {
  const [copied, setCopied] = useState(false);
  // Worked out from the score, so runs saved under the old 3 ft/point rule show the right height too.
  const feet = feetFor(summary.score);
  const share = buildShareText(shareTitle, summary);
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
    <section className="mx-auto flex w-full max-w-md flex-col gap-3" aria-label="Run summary">
      <motion.div
        style={{ filter: "drop-shadow(4px 4px 0 var(--shadow))" }}
        initial={{ y: -40, opacity: 0, rotate: -1.5 }}
        animate={{ y: 0, opacity: 1, rotate: -0.6 }}
        transition={{ type: "spring", stiffness: 160, damping: 17 }}
      >
       <div className="receipt px-5 pb-5 pt-5 text-[13px] leading-snug">
        <div className="text-center">
          <p className="font-display text-xl font-black tracking-tight">BERKRILLION</p>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em]">{heading}</p>
        </div>

        <div className="receipt-rule my-2" />
        <ul className="grid gap-1">
          {results.map((r) => {
            return (
              <li key={r.promptId}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-bold">
                    {r.entityName ?? (r.timedOut ? "(time expired)" : r.answer || "(blank)")}
                  </span>
                  <span className="shrink-0 font-bold">{r.total}</span>
                </div>
                <p className="truncate text-[10.5px] opacity-70">
                  {tierInfo(r.tier).label}
                  {r.ghost && ` · rival ${r.ghost.total}`}
                </p>
              </li>
            );
          })}
        </ul>

        <div className="receipt-rule my-2" />
        <div className="flex items-baseline justify-between text-base font-extrabold">
          <span>TOTAL</span>
          <span>{fmt(summary.score)} PTS</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span>CLIMBED</span>
          <span>
            {fmt(feet)} / {TOWER_FT} FT
          </span>
        </div>
        {summary.ghostScore !== null && (
          <div className="flex items-baseline justify-between gap-2 font-bold">
            <span className="truncate">VS {ghostHandle}</span>
            <span className="shrink-0">
              {summary.ghostScore} · {summary.outcome?.toUpperCase()}
            </span>
          </div>
        )}

        <div className="receipt-rule my-2" />
        <p className="text-center text-[10px]">THANK YOU · COME BACK AT PACIFIC MIDNIGHT</p>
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
