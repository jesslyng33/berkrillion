"use client";

import { CalendarDays, Flame, Moon, Sun, Swords, Users, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import ArchiveModal, { PACKS } from "@/components/ArchiveModal";
import CampanileScene from "@/components/CampanileScene";
import BearTrapMode from "@/components/BearTrapMode";
import { ElevationBar, ElevationRail } from "@/components/ElevationRail";
import GameArena from "@/components/GameArena";
import RankedModal from "@/components/RankedModal";
import ResultsReceipt from "@/components/ResultsReceipt";
import { DivisionEmblem, fmt, TierChip } from "@/components/ui";
import BearMascot from "@/components/BearMascot";
import { BERKELEY_PROMPTS, TOTAL_ENTITIES } from "@/data/berkeleyPrompts";
import type { PackId, Prompt } from "@/data/schema";
import { dayNumber, pacificDateKey, prettyDate, promptsForDate, randomPrompts, ROUNDS_PER_DAY } from "@/lib/dailySeed";
import { divisionFor, pickGhost, type GhostMatch } from "@/lib/ranked";
import { checkArbiter, feetFor, tierInfo, TIER_LIST, type RoundResult } from "@/lib/resolver";
import { setMuted } from "@/lib/sound";
import { useGameStore, type RunMode, type RunSummary } from "@/store/useGameStore";

interface RunConfig {
  mode: RunMode;
  dateKey: string;
  title: string;
  subtitle: string;
  shareTitle: string;
  prompts: Prompt[];
  ghost?: GhostMatch;
  pack?: PackId;
}

type View = "home" | "run" | "receipt" | "beartrap";

export default function Page() {
  const [mounted, setMounted] = useState(false);
  const [todayKey, setTodayKey] = useState("");
  const [view, setView] = useState<View>("home");
  const [run, setRun] = useState<RunConfig | null>(null);
  const [runId, setRunId] = useState(0);
  const [liveScore, setLiveScore] = useState(0);
  const [finished, setFinished] = useState<{ results: RoundResult[]; summary: RunSummary } | null>(null);
  const [rankedOpen, setRankedOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [arbiter, setArbiter] = useState(false);

  const { mmr, streak, muted, theme, history, toggleMute, toggleTheme, recordRun } = useGameStore();

  useEffect(() => {
    setMounted(true);
    setTodayKey(pacificDateKey());
    void checkArbiter().then(setArbiter);
    // Roll over to the new puzzle at Pacific midnight without a reload.
    const id = window.setInterval(() => setTodayKey(pacificDateKey()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => setMuted(muted), [muted]);

  const todayRecord = todayKey ? history[todayKey] : undefined;
  const div = divisionFor(mmr);

  const launch = useCallback((cfg: RunConfig) => {
    setRun(cfg);
    setRunId((n) => n + 1);
    setLiveScore(0);
    setFinished(null);
    setRankedOpen(false);
    setArchiveOpen(false);
    setView("run");
  }, []);

  const startDate = useCallback(
    (dateKey: string) => {
      const n = dayNumber(dateKey);
      const isToday = dateKey === todayKey;
      const ranked = isToday && !history[dateKey];
      launch({
        mode: isToday ? "daily" : "archive",
        dateKey,
        title: `${isToday ? "Daily Climb" : "Archive"} #${n}`,
        subtitle: `${prettyDate(dateKey)} · ${ranked ? "Ranked" : "Unranked replay"}`,
        shareTitle: `BERKRILLION #${n}`,
        prompts: promptsForDate(dateKey, BERKELEY_PROMPTS),
      });
    },
    [todayKey, history, launch],
  );

  const startPack = useCallback(
    (pack: PackId) => {
      const info = PACKS.find((p) => p.id === pack);
      launch({
        mode: "pack",
        dateKey: todayKey,
        title: "Practice Pack",
        subtitle: `${info?.name ?? pack} · Unranked`,
        shareTitle: "BERKRILLION Practice",
        prompts: randomPrompts(BERKELEY_PROMPTS.filter((p) => p.pack === pack), ROUNDS_PER_DAY),
        pack,
      });
    },
    [todayKey, launch],
  );

  const startGauntlet = useCallback(() => {
    const ghost = pickGhost(useGameStore.getState().mmr);
    launch({
      mode: "gauntlet",
      dateKey: todayKey,
      title: "Ranked Gauntlet",
      subtitle: `vs ${ghost.persona.handle} · ${fmt(ghost.mmr)} MMR`,
      shareTitle: "BERKRILLION Gauntlet",
      prompts: randomPrompts(BERKELEY_PROMPTS, 5),
      ghost,
    });
  }, [todayKey, launch]);

  const onFinish = useCallback(
    (results: RoundResult[]) => {
      if (!run) return;
      const summary = recordRun({ mode: run.mode, dateKey: run.dateKey, todayKey, results, ghostMmr: run.ghost?.mmr });
      setFinished({ results, summary });
      setView("receipt");
    },
    [run, todayKey, recordRun],
  );

  const goHome = useCallback(() => {
    setView("home");
    setLiveScore(0);
  }, []);

  /* Keyboard-first: Enter on the home screen starts today's climb. */
  useEffect(() => {
    if (view !== "home" || rankedOpen || archiveOpen || !todayKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      const t = e.target;
      if (t instanceof HTMLButtonElement || t instanceof HTMLInputElement || t instanceof HTMLSelectElement) return;
      // Without this the same keypress would also "click" the freshly focused Start button.
      e.preventDefault();
      startDate(todayKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, rankedOpen, archiveOpen, todayKey, startDate]);

  const railFeet = view === "run" ? feetFor(liveScore) : view === "receipt" && finished ? finished.summary.feet : (todayRecord?.feet ?? 0);
  const railLabel = view === "home" ? "Today's climb" : "This run";

  const packCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of BERKELEY_PROMPTS) m.set(p.pack, (m.get(p.pack) ?? 0) + 1);
    return m;
  }, []);

  if (!mounted || !todayKey) {
    return <div className="grid min-h-dvh place-items-center font-display text-2xl font-black">BERKRILLION</div>;
  }

  return (
    <div className={`relative isolate mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-3 pb-6 sm:px-5 ${view === "run" ? "pt-2 sm:pt-0" : ""}`}>
      <header className={`items-center justify-between gap-2 py-3 ${view === "run" ? "hidden" : "flex"}`}>
        <button className="focusable min-w-0 rounded text-left" onClick={goHome} aria-label="BERKRILLION home">
          <span className="block font-display text-[1.05rem] font-black leading-[0.95] tracking-tight sm:text-3xl">
            BERK
            <br className="sm:hidden" />
            <span className="text-crimson">RILLION</span>
          </span>
          <span className="hidden text-[10px] font-extrabold uppercase tracking-[0.22em] text-muted sm:block">
            #{dayNumber(todayKey)} · {prettyDate(todayKey)} · Pacific
          </span>
        </button>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2" aria-label="Game controls">
          <span className="pill bg-surface" title="Daily streak" aria-label={`${streak} day streak`}>
            <Flame size={12} className="text-crimson" /> <span className="font-mono">{streak}</span>
          </span>
          <button className="btn btn-sm gap-1.5 px-1.5 sm:px-2.5" onClick={() => setRankedOpen(true)} aria-label={`Ranked ladder: ${div.name}, ${mmr} MMR`}>
            <DivisionEmblem id={div.id} size={24} />
            <span className="font-mono text-xs">{fmt(mmr)}</span>
          </button>
          <button className="btn btn-icon" onClick={() => setArchiveOpen(true)} aria-label="Archive and practice packs">
            <CalendarDays size={18} />
          </button>
          <button className="btn btn-icon" onClick={toggleTheme} aria-label={theme === "day" ? "Switch to night mode" : "Switch to day mode"}>
            {theme === "day" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button className="btn btn-icon" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute sound" : "Mute sound"}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </nav>
      </header>

      <CampanileScene feet={railFeet} night={theme === "night"} mode={view === "run" ? "run" : "home"} />

      <div className="flex flex-1 gap-5">
        {view !== "run" && <ElevationRail feet={railFeet} label={railLabel} />}

        <main className="flex min-w-0 flex-1 flex-col gap-3">
          {view !== "beartrap" && view !== "run" && <ElevationBar feet={railFeet} />}

          {view === "run" && run && (
            /* The game panel docks at the bottom so the Campanile climb fills the screen above it. */
            <div className="fixed inset-x-0 bottom-0 z-20 max-h-[50dvh] overflow-y-auto bg-gradient-to-t from-[#0d1b2a] via-[#0d1b2a]/85 to-transparent px-2 pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
              <div className="mx-auto max-w-2xl rounded-xl border-2 border-ink bg-canvas px-3 py-2.5 sm:px-4 sm:py-3" style={{ boxShadow: "4px 4px 0 var(--shadow)" }}>
                <GameArena
                  key={runId}
                  title={run.title}
                  subtitle={run.subtitle}
                  prompts={run.prompts}
                  ghost={run.ghost}
                  onScore={setLiveScore}
                  onFinish={onFinish}
                  onQuit={goHome}
                  variant="dock"
                />
              </div>
            </div>
          )}

          {view === "receipt" && run && finished && (
            <ResultsReceipt
              heading={`${run.title} · ${prettyDate(run.dateKey)}`}
              shareTitle={run.shareTitle}
              summary={finished.summary}
              results={finished.results}
              prompts={run.prompts}
              ghostHandle={run.ghost?.persona.handle}
              onHome={goHome}
              onAgain={run.mode === "gauntlet" ? startGauntlet : run.pack ? () => startPack(run.pack as PackId) : undefined}
              againLabel={run.mode === "gauntlet" ? "Next rival" : "New draw"}
            />
          )}

          {view === "beartrap" && <BearTrapMode prompts={BERKELEY_PROMPTS} onExit={goHome} />}

          {view === "home" && (
            <>
              <section className="card overflow-hidden">
                <div className="grid gap-4 p-4 sm:p-6 md:grid-cols-[1.25fr_1fr] md:items-center">
                  <div className="flex items-start gap-3">
                  <BearMascot size={110} className="hidden shrink-0 sm:block" />
                  <div>
                    <p className="pill bg-gold text-[#18181B]">Daily Climb #{dayNumber(todayKey)}</p>
                    <h1 className="mt-3 font-display text-[2.1rem] font-black leading-[1.02] sm:text-5xl">
                      Everyone knows Top Dog. <span className="text-crimson">What do only you know?</span>
                    </h1>
                    <p className="mt-3 max-w-lg text-sm font-medium text-muted sm:text-base">
                      Seven Berkeley prompts, 25 seconds each. Any valid answer scores, but the rarer it is the more
                      you earn, and every point climbs you 3 feet from BART Plaza toward Grizzly Peak.
                    </p>
                  </div>
                  </div>
                  <div className="rounded-lg border-2 border-ink bg-canvas p-4">
                    {todayRecord ? (
                      <>
                        <p className="text-[10px] font-extrabold uppercase tracking-widest text-muted">Today, banked</p>
                        <p className="font-mono text-4xl font-extrabold leading-tight">{fmt(todayRecord.score)}</p>
                        <p className="font-mono text-sm font-bold text-muted">
                          {fmt(todayRecord.feet)} ft
                          {todayRecord.delta !== null && <span className="text-moss"> · ▲ +{todayRecord.delta} LP</span>}
                        </p>
                        <p className="mt-1 text-xl tracking-widest" aria-label="Tiers earned">
                          {todayRecord.tiers.map((t) => tierInfo(t).emoji).join(" ")}
                        </p>
                        {todayRecord.catchName && <p className="mt-1 truncate text-xs font-bold">The Catch: {todayRecord.catchName}</p>}
                        <p className="mt-2 text-xs font-medium text-muted">New prompts at midnight Pacific.</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button className="btn btn-gold btn-sm" onClick={startGauntlet}>
                            <Swords size={14} /> Ranked Gauntlet
                          </button>
                          <button className="btn btn-sm" onClick={() => startDate(todayKey)}>
                            Replay unranked
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-[10px] font-extrabold uppercase tracking-widest text-muted">
                          {prettyDate(todayKey)} · ranked
                        </p>
                        <p className="font-display text-2xl font-black leading-tight">Same seven prompts for everyone.</p>
                        <p className="mt-1 text-xs font-medium text-muted">Your first run counts toward your MMR.</p>
                        <button className="btn btn-gold mt-3 w-full text-base" onClick={() => startDate(todayKey)}>
                          Start today&apos;s climb <span className="kbd">Enter</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-3" aria-label="Game modes">
                <button className="btn h-auto flex-col items-start gap-1 p-4 text-left" onClick={startGauntlet}>
                  <span className="flex items-center gap-2 font-display text-xl font-black">
                    <Swords size={20} /> Ranked Gauntlet
                  </span>
                  <span className="text-xs font-medium text-muted">Five prompts against a ghost rival. Win or lose LP. Unlimited.</span>
                </button>
                <button className="btn h-auto flex-col items-start gap-1 p-4 text-left" onClick={() => setArchiveOpen(true)}>
                  <span className="flex items-center gap-2 font-display text-xl font-black">
                    <CalendarDays size={20} /> Archive &amp; Packs
                  </span>
                  <span className="text-xs font-medium text-muted">Replay any past day, or drill one of four themed packs.</span>
                </button>
                <button className="btn h-auto flex-col items-start gap-1 p-4 text-left" onClick={() => setView("beartrap")}>
                  <span className="flex items-center gap-2 font-display text-xl font-black">
                    <Users size={20} /> Bear Trap
                  </span>
                  <span className="text-xs font-medium text-muted">2–8 players, one keyboard, a shrinking fuse and three Bear Lives.</span>
                </button>
              </section>

              <section className="card p-4" aria-label="Rarity tiers">
                <h2 className="font-display text-xl font-black">Six ways to score, one way not to</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {[...TIER_LIST].reverse().map((t) => (
                    <li key={t.pts} className="flex items-center justify-between gap-2">
                      <TierChip pts={t.pts} />
                      <span className="font-mono text-sm font-extrabold">{t.pts} pts</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs font-medium text-muted">
                  Speed bonus on top: lock in by 3s for +35% (Express 51B), 6s for +20% (Downhill on Hearst), 12s for
                  +10% (Sather Dash). If the clock reaches 0.0 the prompt is Out of Bounds.
                </p>
                <p className="mt-2 text-xs font-medium text-muted">
                  {BERKELEY_PROMPTS.length} prompts · {fmt(TOTAL_ENTITIES)} scored answers ·{" "}
                  {PACKS.map((p) => `${packCounts.get(p.id) ?? 0} ${p.emoji}`).join(" · ")} ·{" "}
                  {arbiter ? "LLM arbiter on for unlisted answers" : "local dictionary only (no API key set)"}
                </p>
              </section>
            </>
          )}
        </main>
      </div>

      <RankedModal open={rankedOpen} onClose={() => setRankedOpen(false)} todayKey={todayKey} onGauntlet={startGauntlet} />
      <ArchiveModal open={archiveOpen} onClose={() => setArchiveOpen(false)} todayKey={todayKey} onPlayDate={startDate} onPlayPack={startPack} />
    </div>
  );
}
