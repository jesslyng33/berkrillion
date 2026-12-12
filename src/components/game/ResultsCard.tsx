"use client";

import { motion } from "framer-motion";
import { Check, Home, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Prompt } from "@/data/schema";
import { feetFor, prettyName, tierInfo, TOWER_FT, type RoundResult } from "@/lib/game/resolver";
import { fetchDayScores, type SavedRun } from "@/lib/leaderboard/client";
import { boardFor, standingIn } from "@/lib/leaderboard/distribution";
import { fanfare } from "@/lib/sound";
import { fmt } from "@/components/ui";
import DistributionChart from "./DistributionChart";
import { StandingBanner } from "./ScoreBits";

interface Props {
  /** The puzzle's date key (YYYY-MM-DD). */
  date: string;
  dayNumber: number;
  dateLabel: string;
  /** The player's first scored climb of the day (vs a replay). */
  ranked: boolean;
  results: RoundResult[];
  prompts: Prompt[];
  /** "pending" while saving; null when it couldn't be saved (offline, no database). */
  saved: SavedRun | null | "pending";
  onHome: () => void;
}

/** End-of-game card: where you stand, your score, and each answer. Share makes a link to a score card. */
export default function ResultsCard({ date, dayNumber, dateLabel, ranked, results, prompts, saved, onHome }: Props) {
  const score = results.reduce((sum, r) => sum + r.total, 0);
  const feet = feetFor(score);
  const run = saved === "pending" ? null : saved;
  const shareRef = useRef<HTMLButtonElement>(null);
  const [shared, setShared] = useState<"copied" | null>(null);

  // The day's real scores: from the save if it worked, otherwise read separately (a replay, or the save failed).
  const [fetched, setFetched] = useState<number[] | null>(null);
  useEffect(() => {
    if (saved === "pending" || saved) return;
    let live = true;
    fetchDayScores(date).then((s) => live && setFetched(s));
    return () => {
      live = false;
    };
  }, [saved, date]);
  const realScores = run ? run.scores : fetched;
  const board = useMemo(() => (realScores ? boardFor(date, realScores) : null), [date, realScores]);
  // A saved ranked climb is already one of the day's scores; anything else is compared as if added.
  const standing = board ? standingIn(board.scores, score, ranked && !!run) : null;

  useEffect(() => {
    fanfare();
    shareRef.current?.focus({ preventScroll: true });
  }, []);

  const onShare = async () => {
    const outcome = await shareRun({ dayNumber, score, run, betterThan: standing?.betterThan ?? null });
    if (outcome === "copied") {
      setShared("copied");
      window.setTimeout(() => setShared(null), 1800);
    }
  };

  return (
    <motion.section
      className="mx-auto flex w-full max-w-md flex-col gap-3 pb-6"
      aria-label="Results"
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 220, damping: 24 }}
    >
      <div className="card overflow-hidden">
        <StandingBanner standing={standing} ranked={ranked} dayNumber={dayNumber} loading={!board} />

        <div className="px-5 pb-4 pt-4">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
            BERKRILLION #{dayNumber} · {dateLabel}
            {ranked ? "" : " · replay"}
          </p>
          <div className="mt-1 flex items-end justify-between gap-3">
            <p className="font-display text-5xl font-black leading-none">
              {fmt(score)}
              <span className="ml-1.5 font-mono text-base font-bold text-muted">pts</span>
            </p>
            <p className="pb-1 font-mono text-sm font-bold">
              {fmt(feet)} <span className="text-muted">/ {TOWER_FT} ft</span>
            </p>
          </div>
          {board && (
            <div className="mt-4">
              <DistributionChart board={board} score={score} />
            </div>
          )}
        </div>

        <ol className="border-t-2 border-ink">
          {results.map((r, i) => {
            const t = tierInfo(r.tier);
            const prompt = prompts.find((p) => p.id === r.promptId);
            return (
              <li key={r.promptId} className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-b-0 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-muted">{prompt?.text ?? `Prompt ${i + 1}`}</p>
                  <p className="line-clamp-2 break-words text-sm font-bold leading-snug">
                    {r.entityName ? prettyName(r.entityName) : <span className="text-muted">—</span>}
                  </p>
                </div>
                {/* The tier name is printed, not a hover tooltip: phones can't hover. */}
                <span
                  className="flex shrink-0 flex-col items-end rounded-md px-2 py-1 text-right font-mono leading-tight"
                  style={{ background: t.color, color: t.ink }}
                  aria-label={`${t.label}, ${r.tier > 0 ? `${r.total} points` : "no points"}`}
                >
                  <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-normal sm:tracking-wide">
                    <span aria-hidden>{t.emoji} </span>
                    {t.label}
                  </span>
                  <span className="text-[11px] font-extrabold">{r.tier > 0 ? `+${r.total}` : "0"}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex justify-center gap-3">
        <button ref={shareRef} className="btn btn-gold px-6" onClick={onShare} disabled={saved === "pending"}>
          {shared ? <Check size={16} /> : <Share2 size={16} />}
          {shared ? "Link copied" : "Share"}
        </button>
        <button className="btn" onClick={onHome}>
          <Home size={16} /> Home
        </button>
      </div>
      <span className="sr-only" role="status">
        {shared ? "Share link copied to clipboard" : ""}
      </span>
    </motion.section>
  );
}

/**
 * Opens the phone/OS share sheet with the run's link when the browser has one; otherwise copies it.
 * Without a saved run (offline, no database) it shares plain text instead.
 */
async function shareRun({ dayNumber, score, run, betterThan }: { dayNumber: number; score: number; run: SavedRun | null; betterThan: number | null }): Promise<"shared" | "copied" | "failed"> {
  const title = `BERKRILLION #${dayNumber}`;
  const text = `${title} · ${fmt(score)} pts${betterThan !== null ? ` · Better than ${betterThan}% of today's players` : ""}`;
  const url = run ? `${window.location.origin}/s/${run.id}` : null;
  if (url && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "failed"; // the player closed the sheet
    }
  }
  return (await copyText(url ? `${text}\n${url}` : text)) ? "copied" : "failed";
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
