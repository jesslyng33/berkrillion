"use client";

import { motion } from "framer-motion";
import { CalendarDays, Moon, Sun, Trophy, Volume2, VolumeX } from "lucide-react";
import { useState } from "react";
import { LAUNCH_DATE, prettyDate } from "@/lib/daily/calendar";
import { LeaderboardModal, LeaderboardPanel, useBoard } from "./Leaderboard";
import { PLAYER_NAME_MAX, type DailyRecord } from "@/store/useGameStore";
import { TOWER_FT } from "@/lib/game/resolver";
import { PROMO_ENTRY, PROMO_TEXT } from "@/lib/promo";

/** Copies of the message in each half of the ticker; enough that one half is wider than the strip. */
const TICKER_REPEATS = 2;

interface Props {
  dayNumber: number;
  dateLabel: string;
  todayRecord?: DailyRecord;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  theme: "day" | "night";
  muted: boolean;
  onStartToday: () => void;
  onArchive: () => void;
  onFeedback: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

/** Home: the Campanile scene stays visible, with the title on top and the main buttons at the bottom. */
export default function HomeScreen(p: Props) {
  const played = !!p.todayRecord;
  const live = p.dayNumber >= 1;
  const board = useBoard(p.todayRecord);
  const [boardOpen, setBoardOpen] = useState(false);
  const boardProps = { board, dayNumber: p.dayNumber, today: p.todayRecord, name: p.playerName, launched: live };

  return (
    <div className="relative flex min-h-dvh flex-col px-3 pb-4 pt-3 sm:px-5">
      {/* top-right controls */}
      <nav className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5 sm:right-5 sm:gap-2" aria-label="Game controls">
        <div className="flex items-center gap-1 sm:gap-2">
        {/* the side panel is hidden below lg, so phones get a button for the board instead (the wrapper does the
            hiding: .btn's own display would beat lg:hidden) */}
        <span className="contents lg:hidden">
          <button className="btn btn-icon" onClick={() => setBoardOpen(true)} aria-label="Leaderboard" title="Leaderboard">
            <Trophy size={18} />
          </button>
        </span>
        <button className="btn btn-icon" onClick={p.onArchive} aria-label="Past climbs" title="Past climbs">
          <CalendarDays size={18} />
        </button>
        <button
          className="btn btn-icon"
          onClick={p.onToggleTheme}
          aria-label={p.theme === "day" ? "Switch to night mode" : "Switch to day mode"}
        >
          {p.theme === "day" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button className="btn btn-icon" onClick={p.onToggleMute} aria-pressed={p.muted} aria-label={p.muted ? "Unmute sound" : "Mute sound"}>
          {p.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        </div>
        <button
          className="btn font-extrabold uppercase tracking-widest"
          style={{ minHeight: 0, padding: "3px 8px", fontSize: 10, boxShadow: "2px 2px 0 var(--shadow)" }}
          onClick={p.onFeedback}
        >
          Feedback
        </button>
      </nav>

      {/* title: each letter drops in, staggered */}
      <header className="mx-auto mt-20 text-center sm:mt-16">
        <h1
          className="font-mono text-[clamp(2rem,11.2vw,3.2rem)] font-black uppercase leading-none tracking-wide text-gold sm:text-[5.5rem]"
          style={{ WebkitTextStroke: "3px #18181b", textShadow: "5px 5px 0 #18181b", paintOrder: "stroke fill" }}
          aria-label="BERKRILLION"
        >
          {"BERKRILLION".split("").map((ch, i) => (
            <motion.span
              key={i}
              aria-hidden
              className="inline-block"
              initial={{ y: -80, opacity: 0, rotate: -10 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 14, delay: i * 0.045 }}
            >
              {ch}
            </motion.span>
          ))}
        </h1>

        {/* stock-ticker strip under the title: the message scrolls right to left on a loop. Its width is fixed (not
            "fill the parent") so the long hidden row can't widen the page on phones. */}
        <motion.div
          role="marquee"
          aria-label={PROMO_TEXT}
          className="ticker mx-auto mt-3 w-[min(42rem,calc(100vw-2rem))] overflow-hidden border-y-2 py-1"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7, duration: 0.4 }}
        >
          <div className="ticker-track flex w-max" aria-hidden>
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0">
                {Array.from({ length: TICKER_REPEATS }, (_, i) => (
                  <span key={i} className="flex items-center whitespace-nowrap font-mono text-[10px] font-black uppercase sm:text-xs">
                    {/* the negative margin cancels the letter-spacing after the last letter, so the star sits exactly halfway */}
                    <span className="ticker-text -mr-[0.25em] tracking-[0.25em]">{PROMO_TEXT}</span>
                    <span className="ticker-star px-4">★</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </motion.div>

        {/* collapsible rules, closed by default */}
        <motion.details
          className="group mx-auto mt-3 w-fit max-w-lg text-left"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.85, duration: 0.35 }}
        >
          <summary
            className="mx-auto w-fit cursor-pointer list-none rounded-md border-2 border-ink/30 bg-surface/60 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-ink/60 backdrop-blur-sm transition-colors hover:bg-surface/80 hover:text-ink/80 sm:text-xs [&::-webkit-details-marker]:hidden"
          >
            <span className="inline-block transition-transform group-open:rotate-90">▸</span> How to play
          </summary>
          <ul
            className="mt-2 grid gap-1.5 rounded-md border-2 border-ink/30 bg-surface/75 px-4 py-3 font-mono text-[11px] font-bold uppercase leading-snug tracking-wide text-ink/75 backdrop-blur-sm sm:text-xs"
          >
            <li>7 prompts, 25 seconds each.</li>
            <li>Rarer answers score more.</li>
            <li className="sm:whitespace-nowrap">{TOWER_FT} ft to the top of the Campanile.</li>
            <li>One scored play per day.</li>
          </ul>
        </motion.details>
      </header>

      {/* empty middle keeps the tower in view */}
      <div className="flex-1" />

      {/* left column: leaderboard (wide screens only) */}
      <motion.div
        className="absolute left-5 top-1/2 hidden w-60 -translate-y-1/2 flex-col gap-3 lg:flex"
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 1.0, duration: 0.4 }}
      >
        <LeaderboardPanel {...boardProps} onExpand={() => setBoardOpen(true)} />
      </motion.div>
      <LeaderboardModal {...boardProps} open={boardOpen} onClose={() => setBoardOpen(false)} />

      {/* main buttons + footer: pop in large, then settle */}
      <motion.div
        className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center gap-3"
        initial={{ opacity: 0, scale: 1.25, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.95 }}
      >
        <NameBox name={p.playerName} onChange={p.onPlayerNameChange} />
        <button className="btn btn-gold w-full max-w-md py-5 font-mono text-xl uppercase tracking-wide" onClick={p.onStartToday} disabled={!live} autoFocus={live}>
          {live ? (
            <>
              {played ? "Replay today's climb" : "Start today's climb"} <span className="kbd">Enter</span>
            </>
          ) : (
            `Opens ${prettyDate(LAUNCH_DATE)}`
          )}
        </button>
        <p className="flex flex-wrap justify-center gap-2 text-[11px] font-semibold">
          <span className="rounded-md border-2 border-ink bg-surface px-2 py-0.5">
            {live ? `Berkrillion #${p.dayNumber} · ${p.dateLabel}` : `Launches ${prettyDate(LAUNCH_DATE)}`}
          </span>
        </p>
      </motion.div>
    </div>
  );
}

/** "Your name" box right above the start button, the same width as it. Saved in the browser. */
function NameBox({ name, onChange }: { name: string; onChange: (name: string) => void }) {
  return (
    <label
      className="block w-full max-w-md rounded-md border-2 border-ink bg-surface px-3 py-2 font-mono"
      style={{ boxShadow: "3px 3px 0 var(--shadow)" }}
    >
      <span className="text-[11px] font-bold uppercase tracking-widest">Your name:</span>
      <input
        className="mt-1 w-full rounded border-2 border-ink bg-canvas px-2 py-1 text-base font-bold outline-none sm:text-sm focus:border-gold"
        value={name}
        maxLength={PLAYER_NAME_MAX}
        placeholder="You"
        autoComplete="nickname"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Keep Enter here from starting the climb; just finish editing.
          if (e.key === "Enter") {
            e.stopPropagation();
            e.currentTarget.blur();
          }
        }}
      />
      <span className="mt-1.5 block text-[11px] font-bold leading-snug text-[#ee6a2c]">{PROMO_ENTRY}</span>
      <span className="mt-0.5 block text-[10px] font-semibold leading-snug text-ink/60">
        Add your name before you climb to show up on the leaderboard.
      </span>
    </label>
  );
}
