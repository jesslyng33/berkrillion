"use client";

import { Flame, Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { DivisionEmblem, fmt } from "@/components/ui";
import type { DailyRecord } from "@/store/useGameStore";
import type { divisionFor } from "@/lib/ranked";

interface Props {
  dayNumber: number;
  dateLabel: string;
  todayRecord?: DailyRecord;
  streak: number;
  mmr: number;
  division: ReturnType<typeof divisionFor>;
  theme: "day" | "night";
  muted: boolean;
  promptCount: number;
  onStartToday: () => void;
  onArchive: () => void;
  onRanked: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

/** Home: the Campanile scene stays visible, with the title on top and the main buttons at the bottom. */
export default function HomeScreen(p: Props) {
  const played = !!p.todayRecord;

  return (
    <div className="relative flex min-h-dvh flex-col px-3 pb-4 pt-3 sm:px-5">
      {/* top-right controls */}
      <nav className="absolute right-3 top-3 z-10 flex items-center gap-1 sm:right-5 sm:gap-2" aria-label="Game controls">
        <span className="pill bg-surface" title="Daily streak" aria-label={`${p.streak} day streak`}>
          <Flame size={12} className="text-crimson" /> <span className="font-mono">{p.streak}</span>
        </span>
        <button className="btn btn-sm gap-1.5 px-1.5 sm:px-2.5" onClick={p.onRanked} aria-label={`Ranked ladder: ${p.division.name}, ${p.mmr} MMR`}>
          <DivisionEmblem id={p.division.id} size={22} />
          <span className="font-mono text-xs">{fmt(p.mmr)}</span>
        </button>
        <button className="btn btn-icon" onClick={p.onToggleTheme} aria-label={p.theme === "day" ? "Switch to night mode" : "Switch to day mode"}>
          {p.theme === "day" ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        <button className="btn btn-icon" onClick={p.onToggleMute} aria-pressed={p.muted} aria-label={p.muted ? "Unmute sound" : "Mute sound"}>
          {p.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </nav>

      {/* title */}
      <header className="mx-auto mt-12 text-center sm:mt-6">
        <h1
          className="font-display text-[3.2rem] font-black leading-none tracking-tight text-gold sm:text-[5.5rem]"
          style={{ WebkitTextStroke: "3px #18181b", textShadow: "5px 5px 0 #18181b", paintOrder: "stroke fill" }}
        >
          BERKRILLION
        </h1>
        <p className="mx-auto mt-3 w-fit rounded-md border-2 border-ink bg-surface px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest sm:text-xs" style={{ boxShadow: "3px 3px 0 var(--shadow)" }}>
          7 prompts · 25 seconds each · rarer answers climb higher
        </p>
      </header>

      {/* empty middle keeps the tower in view */}
      <div className="flex-1" />

      {/* main buttons + footer */}
      <div className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center gap-3">
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button className="btn btn-gold flex-1 py-4 text-lg" onClick={p.onStartToday} autoFocus>
            {played ? "Replay today (unranked)" : "Start today's climb"} <span className="kbd">Enter</span>
          </button>
          <button className="btn flex-1 py-4 text-lg" onClick={p.onArchive}>
            Practice climb
          </button>
        </div>
        <p className="flex flex-wrap justify-center gap-2 text-[11px] font-semibold">
          <span className="rounded-md border-2 border-ink bg-surface px-2 py-0.5">
            BerKrillion #{p.dayNumber} · {p.dateLabel}
          </span>
          <span className="rounded-md border-2 border-ink bg-surface px-2 py-0.5">
            {p.promptCount} prompts · instant matching with typo suggestions
          </span>
        </p>
      </div>
    </div>
  );
}
