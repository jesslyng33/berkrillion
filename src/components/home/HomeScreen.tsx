"use client";

import { motion } from "framer-motion";
import { CalendarDays, Moon, Sun, Sunset, Trophy, Volume2, VolumeX } from "lucide-react";
import { fmt, Modal } from "@/components/ui";
import { useEffect, useState } from "react";
import { LAUNCH_DATE, pacificDateKey, prettyDate, secondsUntilNextPacificMidnight } from "@/lib/daily/calendar";
import { fetchBoard, type Board } from "@/lib/leaderboard/client";
import { PLAYER_NAME_MAX, type DailyRecord } from "@/store/useGameStore";
import { TIER_LIST, TOWER_FT } from "@/lib/game/resolver";

interface Props {
  dayNumber: number;
  dateLabel: string;
  todayRecord?: DailyRecord;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  theme: "day" | "sunset" | "night";
  muted: boolean;
  streak: number;
  bestScore: number;
  onStartToday: () => void;
  onArchive: () => void;
  onFeedback: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

const BOARD_ROWS = 5;
const BOARD_REFRESH_MS = 60_000;

function cachedBoard(date: string): Board | null {
  try {
    const raw = sessionStorage.getItem(`berkrillion-board:${date}`);
    return raw ? (JSON.parse(raw) as Board) : null;
  } catch {
    return null;
  }
}

/** Fetches (and caches) today's scoreboard once, shared by the "played today" pill, the leaderboard
    sidebar and its mobile modal, instead of each fetching its own copy. */
function useTodayBoard(date: string, scoreDep: number | undefined): Board | null {
  const [board, setBoard] = useState<Board | null>(() => cachedBoard(date));
  useEffect(() => {
    let live = true;
    const load = () =>
      fetchBoard(date)
        .then((b) => {
          if (!live) return;
          setBoard(b);
          try {
            sessionStorage.setItem(`berkrillion-board:${date}`, JSON.stringify(b));
          } catch {
            /* private mode */
          }
        })
        .catch(() => live && setBoard({ available: false }));
    load();
    const id = window.setInterval(load, BOARD_REFRESH_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [date, scoreDep]);
  return board;
}

/** Counts down to the next Pacific midnight, ticking once a second. */
function useNextReset(): string {
  const [secs, setSecs] = useState(secondsUntilNextPacificMidnight);
  useEffect(() => {
    const id = window.setInterval(() => setSecs(secondsUntilNextPacificMidnight()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(h)}:${two(m)}:${two(s)}`;
}

const RULES = [
  "7 prompts, 25 seconds each.",
  "Rarer answers score more.",
  `${TOWER_FT} ft to the top of the Campanile.`,
  "One scored play per day.",
];

/** Home: the Campanile scene stays visible, with the title on top and the main buttons at the bottom. */
export default function HomeScreen(p: Props) {
  const played = !!p.todayRecord;
  const live = p.dayNumber >= 1;
  const date = pacificDateKey();
  const board = useTodayBoard(date, p.todayRecord?.score);
  const nextReset = useNextReset();
  const [boardOpen, setBoardOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);

  return (
    <div className="relative flex min-h-dvh flex-col px-3 pb-4 pt-3 sm:px-5">
      {/* top-right controls */}
      <nav className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5 sm:right-5 sm:gap-2" aria-label="Game controls">
        <div className="flex items-center gap-1 sm:gap-2">
        {/* the leaderboard sits on the left on wide screens; narrower ones open it from here */}
        <button className="btn btn-icon lg:hidden!" onClick={() => setBoardOpen(true)} aria-label="Leaderboard" title="Leaderboard">
          <Trophy size={18} />
        </button>
        <button className="btn btn-icon" onClick={p.onArchive} aria-label="Past climbs" title="Past climbs">
          <CalendarDays size={18} />
        </button>
        <button
          className="btn btn-icon"
          onClick={p.onToggleTheme}
          aria-label={p.theme === "day" ? "Switch to sunset mode" : p.theme === "sunset" ? "Switch to night mode" : "Switch to day mode"}
        >
          {p.theme === "day" ? <Sun size={18} /> : p.theme === "sunset" ? <Sunset size={18} /> : <Moon size={18} />}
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

        <motion.p
          className="mt-2 font-mono text-xs font-bold uppercase tracking-widest text-ink/70 sm:text-sm"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.75, duration: 0.3 }}
        >
          {live ? `The daily climb · #${p.dayNumber}` : `Opens ${prettyDate(LAUNCH_DATE)}`}
        </motion.p>
        <motion.p
          className="mt-1 font-mono text-[11px] font-bold uppercase tracking-widest text-ink sm:text-xs"
          style={{ textShadow: "0 1px 3px rgba(0,0,0,0.35)" }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8, duration: 0.3 }}
        >
          7 prompts · 25 seconds each · rarer answers climb higher
        </motion.p>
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
        <Leaderboard board={board} dayNumber={p.dayNumber} today={p.todayRecord} name={p.playerName} launched={live} />
      </motion.div>
      <Modal open={boardOpen} onClose={() => setBoardOpen(false)} title={live ? `Leaderboard · #${p.dayNumber}` : "Leaderboard"} compact>
        <Leaderboard board={board} dayNumber={p.dayNumber} today={p.todayRecord} name={p.playerName} launched={live} plain />
      </Modal>

      {/* main buttons + footer: each fades in top-to-bottom, after the title */}
      <div className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center gap-3">
        <motion.div className="w-full" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.78, duration: 0.3 }}>
          <NameBox name={p.playerName} onChange={p.onPlayerNameChange} />
        </motion.div>

        <motion.button
          className="btn btn-gold w-full py-7 font-mono text-2xl uppercase tracking-wide"
          onClick={p.onStartToday}
          disabled={!live}
          autoFocus={live}
          initial={{ opacity: 0, scale: 1.2, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.86 }}
        >
          {live ? (
            <>
              {played ? "Replay today's climb" : "Start today's climb"} <span className="kbd">Enter</span>
            </>
          ) : (
            `Opens ${prettyDate(LAUNCH_DATE)}`
          )}
        </motion.button>

        <motion.div
          className="grid w-full grid-cols-2 gap-2"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.02, duration: 0.3 }}
        >
          <button className="btn font-mono text-xs uppercase tracking-widest" onClick={() => setHowToOpen(true)}>
            How to play
          </button>
          <button className="btn font-mono text-xs uppercase tracking-widest" onClick={p.onSettings}>
            Settings
          </button>
        </motion.div>

        {/* ticker: this descent, the countdown to the next one, and the player's streak */}
        <motion.div
          className="w-full rounded-md border-2 border-ink bg-ink px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-widest text-gold"
          style={{ boxShadow: "3px 3px 0 var(--shadow)" }}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.1, duration: 0.3 }}
        >
          <div className="flex items-center justify-between gap-2">
            <span>{live ? `Berkrillion #${p.dayNumber}` : "Not launched"}</span>
            <span>Next {nextReset}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-gold/70">
            <span>Streak {p.streak} day{p.streak === 1 ? "" : "s"}</span>
            <span>Best {fmt(p.bestScore)}</span>
          </div>
        </motion.div>
      </div>

      <Modal open={howToOpen} onClose={() => setHowToOpen(false)} title="How to play" compact>
        <ul className="grid gap-1.5 font-mono text-xs font-bold uppercase leading-snug tracking-wide text-ink/80">
          {RULES.map((r) => (
            <li key={r}>▼ {r}</li>
          ))}
        </ul>
        <p className="mt-3 text-[10px] font-extrabold uppercase tracking-widest text-ink/50">What your answer is worth</p>
        <ul className="mt-1.5 grid gap-1.5">
          {TIER_LIST.map((t) => (
            <li key={t.pts} className="flex items-center gap-2 text-xs font-bold">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-ink text-sm"
                style={{ background: t.color, color: t.ink }}
                aria-hidden
              >
                {t.emoji}
              </span>
              <span className="min-w-0 flex-1 truncate">{t.label}</span>
              <span className="shrink-0 font-mono text-ink/60">+{t.pts}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[10px] font-extrabold uppercase tracking-widest text-ink/50">How the game works</p>
        <ul className="mt-1.5 grid gap-1.5 font-mono text-xs font-bold leading-snug text-ink/75">
          <li>▼ Every prompt and its answers are checked by hand against the real thing.</li>
          <li>▼ An answer's tier is set by how obscure it is, not by what other players type.</li>
        </ul>
      </Modal>
    </div>
  );
}

/**
 * Today's leaderboard on the left of the home screen (wide screens only), from /api/scores.
 * Shows the top rows, plus the player's own row if they're further down.
 * Until Supabase is set up it falls back to just the player's own score.
 */
/** `plain`: no box or heading of its own, for inside the mobile leaderboard modal (which has its own title). */
function Leaderboard({
  board,
  dayNumber,
  today,
  name,
  launched,
  plain = false,
}: {
  board: Board | null;
  dayNumber: number;
  today?: DailyRecord;
  name: string;
  launched: boolean;
  plain?: boolean;
}) {
  const top = board?.available ? (board.top ?? []).slice(0, BOARD_ROWS) : [];
  const me = board?.available ? board.me : null;
  const meInTop = !!me && top.some((r) => r.rank === me.rank && r.name === me.name && r.score === me.score);

  return (
    <aside
      className={plain ? "font-mono text-ink/80" : "rounded-md border-2 border-ink/25 bg-surface/55 px-4 py-3 font-mono text-ink/70 backdrop-blur-sm"}
      aria-label="Leaderboard"
    >
      {!plain && (
        <h2 className="text-[11px] font-bold uppercase tracking-widest text-ink/60">
          {launched ? `Leaderboard · #${dayNumber}` : "Leaderboard"}
        </h2>
      )}
      <ol className={`grid gap-1 text-xs font-bold ${plain ? "" : "mt-2"}`}>
        {board === null ? (
          <li className="px-2 py-1 text-ink/45">Loading…</li>
        ) : board.available ? (
          <>
            {top.map((r, i) => {
              const mine = meInTop && me && r.rank === me.rank && r.name === me.name && r.score === me.score;
              return (
                <li
                  key={i}
                  className={`flex items-center justify-between gap-2 rounded px-2 py-1 ${mine ? "bg-gold/25 text-ink/80" : ""}`}
                >
                  <span className="truncate">
                    {r.rank}. {r.name}
                  </span>
                  <span className="shrink-0">{fmt(r.score)} pts</span>
                </li>
              );
            })}
            {top.length === 0 && <li className="px-2 py-1 text-ink/45">No climbs yet today. Be the first.</li>}
            {me && !meInTop && (
              <li className="mt-1 flex items-center justify-between gap-2 rounded bg-gold/25 px-2 py-1 text-ink/80">
                <span className="truncate">
                  {me.rank}. {me.name}
                </span>
                <span className="shrink-0">{fmt(me.score)} pts</span>
              </li>
            )}
          </>
        ) : (
          <li className="flex items-center justify-between rounded bg-gold/25 px-2 py-1 text-ink/80">
            <span className="truncate">{name.trim() || "You"}</span>
            <span>{today ? `${fmt(today.score)} pts` : "not played"}</span>
          </li>
        )}
      </ol>
      <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-ink/45">
        {board === null
          ? " "
          : board.available
            ? `${fmt(board.total ?? 0)} climber${board.total === 1 ? "" : "s"} today`
            : "Live rankings coming soon"}
      </p>
    </aside>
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
      <span className="mt-1.5 block text-[10px] font-semibold leading-snug text-ink/60">
        Add your name before you climb to show up on the leaderboard.
      </span>
    </label>
  );
}
