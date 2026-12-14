"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, Menu, Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import ArchiveModal from "@/components/home/ArchiveModal";
import FeedbackModal from "@/components/home/FeedbackModal";
import CampanileScene, { TOWER_FT, towerFeetFor } from "@/components/scene/CampanileScene";
import ImpactLayer, { type ImpactEvent } from "@/components/scene/ImpactLayer";
import HomeScreen from "@/components/home/HomeScreen";
import ClimbHud from "@/components/game/ClimbHud";
import GameArena from "@/components/game/GameArena";
import { primeKeyboard } from "@/lib/mobileKeyboard";
import { useCssHeight } from "@/lib/viewportLayout";
import ResultsCard from "@/components/game/ResultsCard";
import SettingsModal from "@/components/SettingsModal";
import { addDays, dayNumber, LAUNCH_DATE, pacificDateKey, pacificTimeOfDay, prettyDate } from "@/lib/daily/calendar";
import { judgeGuessRemote, loadDay } from "@/lib/content/client";
import type { PublicPrompt } from "@/lib/game/verdict";
import { submitRun, type SavedRun } from "@/lib/leaderboard/client";
import { feetFor, type RoundResult } from "@/lib/game/resolver";
import { impactFor } from "@/lib/game/impact";
import { setMuted } from "@/lib/sound";
import { useGameStore, type RunMode, type RunSummary } from "@/store/useGameStore";

interface RunConfig {
  mode: RunMode;
  dateKey: string;
  title: string;
  subtitle: string;
  shareTitle: string;
  /** The questions only: guesses are judged by the server. */
  prompts: PublicPrompt[];
}

type View = "home" | "run" | "receipt";

export default function Page() {
  const [mounted, setMounted] = useState(false);
  const [todayKey, setTodayKey] = useState("");
  const [view, setView] = useState<View>("home");
  const [run, setRun] = useState<RunConfig | null>(null);
  const [runId, setRunId] = useState(0);
  const [liveScore, setLiveScore] = useState(0);
  const [progress, setProgress] = useState<{ round: number; tiers: number[] }>({ round: 0, tiers: [] });
  const [finished, setFinished] = useState<{ results: RoundResult[]; summary: RunSummary } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [impact, setImpact] = useState<ImpactEvent | null>(null);
  /** The finished run as saved on the server (share id + percentile); "pending" while it saves. */
  const [saved, setSaved] = useState<SavedRun | null | "pending">(null);
  /** Why the last Start didn't open a climb (the puzzle couldn't be loaded). */
  const [startError, setStartError] = useState<string | null>(null);
  const starting = useRef(false);

  const { muted, theme, colorblind, shareLink, history, playerName, toggleMute, toggleTheme, setTheme, setPlayerName, recordRun } = useGameStore();

  useEffect(() => {
    setMounted(true);
    setTodayKey(pacificDateKey());
    // Roll over to the new puzzle at Pacific midnight without a reload.
    const id = window.setInterval(() => setTodayKey(pacificDateKey()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.colorblind = String(colorblind);
  }, [colorblind]);

  /* Every visit starts matching real Pacific time of day; the moon/sun button overrides it for the rest of the visit. */
  useEffect(() => setTheme(pacificTimeOfDay()), [setTheme]);
  useEffect(() => setMuted(muted), [muted]);

  const todayRecord = todayKey ? history[todayKey] : undefined;

  /* Fetch today's questions as soon as the date is known, so Start opens the climb without waiting. */
  useEffect(() => {
    if (todayKey) loadDay(todayKey).catch(() => undefined); // a failure shows when Start is pressed
  }, [todayKey]);

  const launch = useCallback((cfg: RunConfig) => {
    setRun(cfg);
    setRunId((n) => n + 1);
    setLiveScore(0);
    setProgress({ round: 0, tiers: [] });
    setFinished(null);
    setSaved(null);
    setImpact(null);
    setArchiveOpen(false);
    setView("run");
  }, []);

  const startDate = useCallback(
    async (dateKey: string) => {
      if (dateKey < LAUNCH_DATE || starting.current) return;
      starting.current = true;
      setStartError(null);
      try {
        const prompts = await loadDay(dateKey);
        const n = dayNumber(dateKey);
        const isToday = dateKey === todayKey;
        const ranked = isToday && !history[dateKey];
        launch({
          mode: isToday ? "daily" : "archive",
          dateKey,
          title: `${isToday ? "Daily Climb" : "Archive"} #${n}`,
          subtitle: `${prettyDate(dateKey)} · ${ranked ? "Ranked" : "Unranked replay"}`,
          shareTitle: `BERKRILLION #${n}`,
          prompts,
        });
      } catch (err) {
        setStartError((err as Error).message);
      } finally {
        starting.current = false;
      }
    },
    [todayKey, history, launch],
  );

  /* Dev only: ?day=2 plays that day's prompts right away, as an unranked replay (never sent to the leaderboard). */
  const previewed = useRef(false);
  const dockRef = useCssHeight("--dock-h");
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || previewed.current || !todayKey) return;
    const n = Number(new URLSearchParams(window.location.search).get("day"));
    if (!Number.isInteger(n) || n < 1) return;
    previewed.current = true;
    const dateKey = addDays(LAUNCH_DATE, n - 1);
    if (dateKey === todayKey) return; // today plays normally from the home screen
    void startDate(dateKey);
  }, [todayKey, startDate]);

  const onFinish = useCallback(
    (results: RoundResult[]) => {
      if (!run) return;
      const summary = recordRun({ mode: run.mode, dateKey: run.dateKey, todayKey, results, });
      // Every finished climb is saved (for its share link and answer data). The player's first scored
      // climb of the day also goes on the leaderboard; anything else is a replay.
      setSaved("pending");
      const thisRun = runId;
      submitRun({ date: run.dateKey, mode: summary.ranked ? "daily" : "archive", name: useGameStore.getState().playerName, results }).then(
        (r) => setSaved((cur) => (cur === "pending" && latestRunId.current === thisRun ? r : cur)),
      );
      setFinished({ results, summary });
      setView("receipt");
    },
    [run, runId, todayKey, recordRun],
  );
  const latestRunId = useRef(runId);
  latestRunId.current = runId;

  const goHome = useCallback(() => {
    setView("home");
    setLiveScore(0);
    setImpact(null);
  }, []);

  /** An answer landed: drive the screen effects, plus a phone buzz scaled by tier (off when muted). */
  const onImpact = useCallback(
    (tier: number) => {
      setImpact({ id: Date.now(), tier });
      const pattern = impactFor(tier).hapticMs;
      if (!muted && pattern.length > 0 && typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([...pattern]);
      }
    },
    [muted],
  );

  /* Keyboard-first: Enter on the home screen starts today's climb. */
  useEffect(() => {
    if (view !== "home" || archiveOpen || feedbackOpen || !todayKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      const t = e.target;
      if (t instanceof HTMLButtonElement || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      // Without this the same keypress would also "click" the freshly focused Start button.
      e.preventDefault();
      void startDate(todayKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, archiveOpen, feedbackOpen, todayKey, startDate]);

  const judge = useCallback((promptId: string, answer: string) => judgeGuessRemote(run?.dateKey ?? todayKey, promptId, answer), [run, todayKey]);

  const railFeet = view === "run" ? feetFor(liveScore) : view === "receipt" && finished ? feetFor(finished.summary.score) : (todayRecord?.feet ?? 0);


  if (!mounted || !todayKey) {
    // Same sky as the scene, so the page fades into it instead of flashing from a blank screen.
    return <div className="min-h-dvh" style={{ background: "linear-gradient(180deg,#4a9be6 0%,#8cc8f2 55%,#d6ecfa 100%)" }} aria-busy="true" />;
  }

  return (
    <div className={`relative isolate mx-auto flex min-h-dvh w-full flex-col ${view === "home" ? "" : "max-w-6xl px-3 pb-6 sm:px-5"} ${view === "run" ? "pt-2 sm:pt-0" : ""}`}>
      <header className={`items-start justify-between gap-2 pb-4 pt-3 ${view === "run" || view === "home" ? "hidden" : "flex"}`}>
        <button className="focusable mt-5 min-w-0 rounded text-left sm:mt-9" onClick={goHome} aria-label="BERKRILLION home">
          {/* same look as the home title and its label badge, just smaller */}
          <span
            className="block font-display text-[clamp(1.2rem,6.4vw,1.5rem)] font-black leading-none tracking-tight text-gold sm:text-4xl"
            style={{ WebkitTextStroke: "2px #18181b", textShadow: "3px 3px 0 #18181b", paintOrder: "stroke fill" }}
          >
            BERKRILLION
          </span>
          <span
            className="mt-2 hidden w-fit rounded-md border-2 border-ink bg-surface px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-widest text-ink sm:block"
            style={{ boxShadow: "3px 3px 0 var(--shadow)" }}
          >
            #{dayNumber(todayKey)} · {prettyDate(todayKey)}
          </span>
        </button>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2" aria-label="Game controls">
          <button className="btn btn-icon" onClick={() => setArchiveOpen(true)} aria-label="Past climbs">
            <CalendarDays size={18} />
          </button>
          <button
            className="btn btn-icon"
            onClick={toggleTheme}
            aria-label={theme === "day" ? "Switch to night mode" : "Switch to day mode"}
          >
            {theme === "day" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="btn btn-icon" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute sound" : "Mute sound"}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </nav>
      </header>

      {/* home always shows the bear back at the bottom, even after today's climb */}
      <CampanileScene feet={view === "home" ? 0 : railFeet} timeOfDay={theme} mode={view === "run" ? "run" : "home"} impact={view === "run" ? impact : null} />
      {view === "run" && <ImpactLayer impact={impact} />}

      <AnimatePresence mode="wait">
      {view === "home" ? (
        <motion.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.25 }}>
        <HomeScreen
          dayNumber={dayNumber(todayKey)}
          dateLabel={prettyDate(todayKey)}
          todayRecord={todayRecord}
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          theme={theme}
          muted={muted}
          onStartToday={() => {
            primeKeyboard();
            void startDate(todayKey);
          }}
          onArchive={() => setArchiveOpen(true)}
          onFeedback={() => setFeedbackOpen(true)}
          onToggleTheme={toggleTheme}
          onToggleMute={toggleMute}
        />
        </motion.div>
      ) : (
      <motion.div key="run" className="flex flex-1 gap-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
        <main className="flex min-w-0 flex-1 flex-col gap-3">

          {view === "run" && run && (
            <ClimbHud
              climbedFt={towerFeetFor(railFeet)}
              towerFt={TOWER_FT}
              score={liveScore}
              round={progress.round}
              rounds={run.prompts.length}
              tiers={progress.tiers}
              onSettings={() => setSettingsOpen(true)}
            />
          )}
          {view === "run" && run && (
            /* The game panel docks at the bottom so the Campanile climb fills the screen above it. */
            <div ref={dockRef} className="vv-bottom fixed inset-x-0 z-20 max-h-[50dvh] overflow-y-auto px-2 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
              <div className="mx-auto max-w-2xl">
                <GameArena
                  key={runId}
                  title={run.title}
                  subtitle={run.subtitle}
                  prompts={run.prompts}
                  judge={judge}
                  onScore={setLiveScore}
                  onProgress={setProgress}
                  onImpact={onImpact}
                  onFinish={onFinish}
                  onQuit={goHome}
                  variant="dock"
                />
              </div>
            </div>
          )}

          {view === "receipt" && run && finished && (
            <ResultsCard
              date={run.dateKey}
              dayNumber={dayNumber(run.dateKey)}
              dateLabel={prettyDate(run.dateKey)}
              ranked={finished.summary.ranked}
              results={finished.results}
              prompts={run.prompts}
              saved={saved}
              shareLink={shareLink}
              onHome={goHome}
            />
          )}

        </main>
      </motion.div>
      )}
      </AnimatePresence>

      {startError && view === "home" && (
        <p
          className="fixed inset-x-0 bottom-28 z-30 mx-auto w-fit max-w-[90vw] rounded-md border-2 border-ink bg-surface px-3 py-2 text-center text-sm font-bold text-crimson"
          style={{ boxShadow: "3px 3px 0 var(--shadow)" }}
          role="alert"
        >
          {startError}
        </p>
      )}

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} playerName={playerName} />
      <ArchiveModal open={archiveOpen} onClose={() => setArchiveOpen(false)} todayKey={todayKey} onPlayDate={(d) => {
          primeKeyboard();
          void startDate(d);
        }} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {view !== "run" && (
        <button className="btn btn-icon fixed left-3 top-3 z-40" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          <Menu size={18} />
        </button>
      )}
    </div>
  );
}
