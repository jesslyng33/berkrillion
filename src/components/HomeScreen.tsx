"use client";

import { CalendarDays, Flame, Moon, Sun, Swords, Users, Volume2, VolumeX } from "lucide-react";
import { DivisionEmblem, fmt, TierChip } from "@/components/ui";
import type { DailyRecord } from "@/store/useGameStore";
import { tierInfo, TIER_LIST } from "@/lib/resolver";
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
  onGauntlet: () => void;
  onArchive: () => void;
  onBearTrap: () => void;
  onRanked: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

/** Home: the Campanile scene stays visible, with the title on top, panels at the sides and the main buttons at the bottom. */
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
          Daily Climb #{p.dayNumber} · 7 prompts · 25 sec each · new every midnight
        </p>
      </header>

      {/* side panels (stack under the buttons on small screens) */}
      <div className="mt-6 flex flex-1 flex-col gap-4 lg:mt-0 lg:flex-row lg:items-start lg:justify-between lg:pt-10">
        {/* left: today + modes */}
        <section className="card order-2 w-full p-4 lg:order-1 lg:w-[300px]" aria-label="Today and game modes">
          <h2 className="font-display text-xl font-black">Today</h2>
          {played && p.todayRecord ? (
            <div className="mt-2">
              <p className="font-mono text-3xl font-extrabold leading-none">{fmt(p.todayRecord.score)} pts</p>
              <p className="mt-1 font-mono text-xs font-bold text-muted">
                {fmt(p.todayRecord.feet)} ft{p.todayRecord.delta !== null && <span className="text-moss"> · ▲ +{p.todayRecord.delta} LP</span>}
              </p>
              <p className="mt-1 text-lg tracking-widest" aria-label="Tiers earned">
                {p.todayRecord.tiers.map((t) => tierInfo(t).emoji).join(" ")}
              </p>
              {p.todayRecord.catchName && <p className="truncate text-xs font-bold">Best: {p.todayRecord.catchName}</p>}
            </div>
          ) : (
            <p className="mt-1 text-sm font-medium text-muted">Same seven prompts for everyone. Your first run counts toward your MMR.</p>
          )}

          <h2 className="mt-4 font-display text-xl font-black">More ways to play</h2>
          <div className="mt-2 grid gap-2">
            <ModeButton icon={<Swords size={16} />} title="Ranked Gauntlet" blurb="5 prompts vs a ghost rival. Win or lose LP." onClick={p.onGauntlet} />
            <ModeButton icon={<CalendarDays size={16} />} title="Archive & Packs" blurb="Replay past days or drill a themed pack." onClick={p.onArchive} />
            <ModeButton icon={<Users size={16} />} title="Bear Trap" blurb="2–8 players, one keyboard, three lives." onClick={p.onBearTrap} />
          </div>
        </section>

        {/* right: how it works */}
        <section className="card order-3 w-full p-4 lg:w-[320px]" aria-label="How it works">
          <h2 className="font-display text-xl font-black">How it works</h2>
          <ul className="mt-2 grid gap-2 text-sm font-medium leading-snug">
            <li>
              <b>Name anything Berkeley</b> that fits the prompt. Wrong guesses don't end the round, so keep trying until the 25 seconds run out.
            </li>
            <li>
              <b>Rarer climbs higher.</b> Obvious answers barely move you. Deep cuts send your bear up the Campanile.
            </li>
            <li>
              <b>Be quick.</b> Locking in early adds a speed bonus.
            </li>
          </ul>
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Rarity tiers">
            {[...TIER_LIST]
              .filter((t) => t.pts > 0)
              .map((t) => (
                <li key={t.pts} className="flex items-center gap-1">
                  <TierChip pts={t.pts} />
                  <span className="font-mono text-[11px] font-extrabold">{t.pts}</span>
                </li>
              ))}
          </ul>
        </section>

        {/* center spacer keeps the tower visible between the panels on wide screens */}
        <div className="order-1 hidden flex-1 lg:order-2 lg:block" />
      </div>

      {/* main buttons + footer */}
      <div className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center gap-3 lg:mt-auto">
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

function ModeButton({ icon, title, blurb, onClick }: { icon: React.ReactNode; title: string; blurb: string; onClick: () => void }) {
  return (
    <button className="btn h-auto flex-col items-start gap-0.5 px-3 py-2 text-left" onClick={onClick}>
      <span className="flex items-center gap-2 self-start font-display text-base font-black">
        {icon} {title}
      </span>
      <span className="text-xs font-medium text-muted">{blurb}</span>
    </button>
  );
}
