"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "framer-motion";
import { CornerDownLeft, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Entity, Question } from "@/data/schema";
import type { GhostMatch } from "@/lib/game/ranked";
import { fetchReveal, judgeRemote } from "@/lib/game/remote";
import { liveCheckOf, livePts } from "@/lib/game/live";
import { feetFor, missTauntFor, prettyName, ROUND_SECONDS, tierInfo, type RoundResult } from "@/lib/game/resolver";
import { towerFeetFor } from "@/components/scene/CampanileScene";
import { isTouchDevice } from "@/lib/mobileKeyboard";
import { useFitText } from "@/lib/viewportLayout";
import { buzz, heartbeat, keyClick, startAmbience, stopAmbience, tick, tierChime } from "@/lib/sound";
import { impactFor, scaledImpact } from "@/lib/game/impact";
import { useGameStore } from "@/store/useGameStore";
import RevealOverlay from "./RevealOverlay";
import { fmt } from "@/components/ui";

export const CATEGORY_LABEL: Record<string, string> = {
  eats: "Eats",
  coffee: "Coffee & Bakeries",
  campus: "Campus",
  lore: "Cal Lore",
  outdoors: "Parks & Hills",
  culture: "Culture",
  life: "Berkeley Life",
  academic: "Academic",
  clubs: "Clubs",
  people: "People",
  greek: "Frats & Sororities",
  food: "Food",
  location: "Location",
  bayarea: "Bay Area",
};

type Phase = "ready" | "active" | "reveal";

/** The last wrong guess this round, and the answer it was probably aiming at. */
interface Miss {
  typed: string;
  suggestion: { name: string } | null;
}

const REVEAL_MS = 2200;

/** What /api/check says about a guess the list doesn't have (see src/app/api/check/route.ts). */
type LiveVerdict = { verdict: "bank"; entityName: string; pts: Entity["pts"]; note: string } | { verdict: "live"; name?: string } | { verdict: "no" } | { available: false };

interface Props {
  title: string;
  subtitle: string;
  /** The puzzle's date (YYYY-MM-DD): the server checks each guess against that day's answer lists. */
  date: string;
  prompts: Question[];
  ghost?: GhostMatch;
  onScore: (score: number) => void;
  onFinish: (results: RoundResult[]) => void;
  onQuit: () => void;
  /** "dock": compact single-card layout for the bottom of the Campanile climb screen. */
  variant?: "full" | "dock";
  /** Called whenever the round or results change: current prompt index and each finished round's tier. */
  onProgress?: (p: { round: number; tiers: number[] }) => void;
  /** Called once when an answer lands (or the clock runs out), with its tier, to drive screen effects. */
  onImpact?: (tier: number) => void;
}

/** Renders fixed overlays straight into <body>, outside any scrolling or transformed container. */
function floatTo(node: React.ReactNode) {
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}

export default function GameArena({ title, subtitle, date, prompts, ghost, onScore, onFinish, onQuit, variant = "full", onProgress, onImpact }: Props) {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("ready");
  const [value, setValue] = useState("");
  const [remaining, setRemaining] = useState(ROUND_SECONDS);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [paused, setPaused] = useState(false);
  const [miss, setMiss] = useState<Miss | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  /** The guess being checked (by the server, or live by Google Places or Wikidata) when that's slow enough to say so.
   *  The clock is paused for every check (checkingAtRef), whether or not this shows. */
  const [checking, setChecking] = useState<string | null>(null);
  const checkingAtRef = useRef<number | null>(null);
  const roundRef = useRef(0);
  const [flashKey, setFlashKey] = useState(0);
  const suggestCorrections = useGameStore((s) => s.suggestCorrections);

  const inputRef = useRef<HTMLInputElement>(null);
  const startRef = useRef(0);
  const revealAtRef = useRef(0);
  const mountedAtRef = useRef(0);
  const resultsRef = useRef<RoundResult[]>([]);
  const lastBeatRef = useRef(99);
  const phaseRef = useRef<Phase>("ready");
  phaseRef.current = phase;
  const reduce = !!useReducedMotion();
  const [cardRef, animateCard] = useAnimate<HTMLDivElement>();
  const fitRef = useFitText("#prompt-text");

  const prompt = prompts[idx];
  roundRef.current = idx;
  const score = results.reduce((acc, r) => acc + r.total, 0);
  const ghostScore = results.reduce((acc, r) => acc + (r.ghost?.total ?? 0), 0);
  const current = results[idx];

  useEffect(() => {
    onProgress?.({ round: idx, tiers: results.map((r) => r.tier) });
  }, [idx, results, onProgress]);

  /**
   * Starts a round with the clock running and the box ready to type in. Called from a tap or Enter: the state is
   * committed synchronously (flushSync) so the input is visible and editable when it's focused inside that same
   * gesture, which is the only time iOS and Android will open the on-screen keyboard.
   */
  const startRound = useCallback((sync: boolean) => {
    const reset = () => {
      setValue("");
      setMiss(null);
      setChecking(null);
      setRemaining(ROUND_SECONDS);
      setPaused(false);
      setFlashKey(0);
      setPhase("active");
    };
    if (sync) flushSync(reset);
    else reset();
    checkingAtRef.current = null;
    lastBeatRef.current = 99;
    startRef.current = performance.now();
    phaseRef.current = "active";
    tick();
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  /** From a tap or key press. */
  const beginRound = useCallback(() => startRound(true), [startRound]);

  /* Whenever a round goes live, the answer box has focus (it takes it over from the keyboard primer on phones). */
  useEffect(() => {
    if (phase === "active") inputRef.current?.focus({ preventScroll: true });
  }, [phase, idx]);

  /** Ends the round: with the matched answer, or with nothing when the clock ran out. */
  const finishRound = useCallback(
    (answer: string, entity: Entity | null, timedOut: boolean, viaArbiter = false) => {
      if (phaseRef.current !== "active") return;
      const elapsed = Math.min(ROUND_SECONDS, (performance.now() - startRef.current) / 1000);
      const tier = entity?.pts ?? 0;
      const result: RoundResult = {
        promptId: prompt.id,
        answer,
        entityName: entity?.name ?? null,
        note: entity?.note ?? null,
        tier,
        total: tier,
        elapsed: Math.round(elapsed * 10) / 10,
        timedOut,
        viaArbiter,
        // A rival's answer would need the answer list, which only the server has now; no mode starts a rival yet.
        ghost: undefined,
      };
      void fetchReveal(date, prompt.id); // so the round's reveal is ready by the time its card shows
      tierChime(tier);
      onImpact?.(tier);
      revealAtRef.current = performance.now();
      // On a phone the keyboard would cover half the tier reveal: drop it. The docked climb's "Climb" tap brings it
      // back (the full layout can auto-advance without a tap, which couldn't reopen it, so it keeps the keyboard up).
      if (variant === "dock" && isTouchDevice()) inputRef.current?.blur();
      const next = [...resultsRef.current, result];
      resultsRef.current = next;
      setResults(next);
      onScore(next.reduce((acc, r) => acc + r.total, 0));
      phaseRef.current = "reveal";
      setPhase("reveal");
    },
    [prompt, date, onScore, onImpact, variant],
  );

  /**
   * Exact answers send instantly. A near-miss never sends on its own: it asks "Did you mean X?" and
   * keeps the guess in the box. A plain miss clears the box so the player can try again.
   */
  const showMiss = useCallback((typed: string, suggestion: { name: string } | null) => {
    buzz();
    setMiss({ typed, suggestion });
    if (!suggestion) setValue("");
    setShakeKey((k) => k + 1);
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  /**
   * A miss on a place or people prompt gets one more chance: the server asks Google Places or Wikidata whether it's
   * real and the right kind of answer. Any failure is just a normal miss.
   */
  const checkLive = useCallback(
    async (typed: string): Promise<{ entity: Entity; live: boolean } | null> => {
      let res: LiveVerdict | null = null;
      try {
        const r = await fetch("/api/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ promptId: prompt.id, answer: typed }),
          signal: AbortSignal.timeout(7000),
        });
        res = r.ok ? ((await r.json()) as LiveVerdict) : null;
      } catch {
        res = null;
      }
      if (res && "verdict" in res && res.verdict === "bank") {
        return { entity: { name: res.entityName, pts: res.pts, note: res.note, aliases: [] }, live: false };
      }
      const check = liveCheckOf(prompt);
      if (res && "verdict" in res && res.verdict === "live" && check) {
        return { entity: { name: res.name?.trim() || prettyName(typed), pts: livePts(check), note: "", aliases: [] }, live: true };
      }
      return null;
    },
    [prompt],
  );

  /**
   * Sends a guess to the server, which has the answer lists. The clock pauses while it checks, so a slow connection
   * never costs time; "Checking answer…" only shows when it takes a moment.
   */
  const guess = useCallback(
    async (raw: string) => {
      if (phaseRef.current !== "active" || checkingAtRef.current !== null) return;
      const typed = raw.trim();
      if (!typed) return;
      const round = roundRef.current;
      checkingAtRef.current = performance.now();
      const slow = setTimeout(() => setChecking(typed), 350);

      const verdict = await judgeRemote(date, prompt.id, typed);
      let found: { entity: Entity; live: boolean } | null = null;
      if (verdict.kind === "miss" && liveCheckOf(prompt) && roundRef.current === round && phaseRef.current === "active") {
        setChecking(typed);
        found = await checkLive(typed);
      }

      clearTimeout(slow);
      if (checkingAtRef.current === null || roundRef.current !== round || phaseRef.current !== "active") return;
      startRef.current += performance.now() - checkingAtRef.current; // resume the clock where it stopped
      checkingAtRef.current = null;
      setChecking(null);

      if (verdict.kind === "match") return finishRound(typed, { ...verdict.entity, aliases: [] }, false);
      if (found) return finishRound(typed, found.entity, false, found.live);
      showMiss(typed, verdict.kind === "suggest" && suggestCorrections ? { name: verdict.name } : null);
    },
    [date, prompt, finishRound, checkLive, showMiss, suggestCorrections],
  );

  /** Enter (or tapping the chip) puts the suggested answer in the box; a second Enter sends it. */
  const fillSuggestion = useCallback(() => {
    if (!miss?.suggestion) return;
    setValue(miss.suggestion.name);
    setMiss(null);
    inputRef.current?.focus({ preventScroll: true });
  }, [miss]);

  const advance = useCallback(() => {
    if (phaseRef.current !== "reveal") return;
    // Ignore the same Enter press that locked the answer.
    if (performance.now() - revealAtRef.current < 280) return;
    if (idx + 1 >= prompts.length) {
      phaseRef.current = "ready";
      onFinish(results);
      return;
    }
    // Commit the next prompt in the same synchronous pass as the round reset, so the old prompt never shows
    // for a frame with the clock running (auto-advance comes from a timer, not a click).
    flushSync(() => setIdx(idx + 1));
    beginRound();
  }, [idx, prompts.length, results, onFinish, beginRound]);

  /* The 25.0s clock. Timestamps, not tick counts, so it never drifts. */
  useEffect(() => {
    if (phase !== "active") return;
    const id = window.setInterval(() => {
      const el = (performance.now() - startRef.current) / 1000;
      if (checkingAtRef.current !== null) return; // paused while the answer is checked live
      const left = Math.max(0, ROUND_SECONDS - el);
      setRemaining(left);
      if (left <= 5 && Math.ceil(left) < lastBeatRef.current && left > 0) {
        lastBeatRef.current = Math.ceil(left);
        heartbeat();
        setFlashKey((k) => k + 1);
      }
      if (left <= 0) finishRound(miss?.typed ?? "", null, true);
    }, 50);
    return () => window.clearInterval(id);
  }, [phase, finishRound, miss]);

  /* The prompt card shakes along with the scene when an answer lands: half as hard, same timing. */
  const landedTier = phase === "reveal" ? current?.tier : undefined;
  useEffect(() => {
    if (landedTier === undefined || !cardRef.current) return;
    const fx = scaledImpact(impactFor(landedTier), reduce);
    const a = fx.shakePx / 2;
    if (a <= 0) return;
    const tilt = fx.shakeStyle === "no" ? [0, 0] : [0, -a * 0.12, a * 0.08, 0];
    animateCard(cardRef.current, { x: [0, -a, a, -a * 0.5, a * 0.25, 0], rotate: tilt }, { duration: fx.shakeMs / 1000, ease: "easeOut" });
  }, [landedTier, idx, reduce, animateCard, cardRef]);

  /* Reveal auto-advance. */
  useEffect(() => {
    if (phase !== "reveal" || paused || variant === "dock") return;
    const id = window.setTimeout(advance, REVEAL_MS);
    return () => window.clearTimeout(id);
  }, [phase, paused, advance, variant]);

  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);

  /* Background Berkeley soundscape for the duration of this run. */
  useEffect(() => {
    startAmbience();
    return () => stopAmbience();
  }, []);

  /* The docked climb has no Start card: the first prompt begins as soon as the run opens. */
  useEffect(() => {
    if (variant === "dock" && phaseRef.current === "ready") startRound(false);
  }, [variant, startRound]);

  /* Enter works even when focus has wandered off the input. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.target === inputRef.current) return;
      if (e.target instanceof HTMLButtonElement) return;
      // Skip the keypress that launched this run from the home screen.
      if (phaseRef.current === "ready") {
        if (performance.now() - mountedAtRef.current > 280) beginRound();
      } else if (phaseRef.current === "reveal") advance();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [beginRound, advance]);

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.repeat) return;
    e.preventDefault();
    // While "Did you mean X?" is showing for the guess still in the box, Enter fills X in.
    if (phase === "active" && miss?.suggestion && value.trim() === miss.typed) {
      fillSuggestion();
      return;
    }
    if (phase === "active" && value.trim()) guess(value);
    else if (phase === "reveal") advance();
  };

  const urgent = phase === "active" && remaining <= 5;
  const showInput = phase === "active";

  if (variant === "dock") {
    const t = current ? tierInfo(current.tier) : null;
    const pct = (remaining / ROUND_SECONDS) * 100;
    const isLast = idx + 1 >= prompts.length;
    const secs = Math.ceil(remaining);
    const revealing = phase === "reveal" && current && t;
    // Feet this answer climbed on the real 307 ft tower (what the top bar shows).
    const climbedThisRound = current ? towerFeetFor(feetFor(score)) - towerFeetFor(feetFor(score - current.total)) : 0;
    return (
      <section className="flex flex-col gap-2" aria-label={title}>
        {urgent && flashKey > 0 && floatTo(<div key={flashKey} className="vignette-flash" aria-hidden />)}
        {/* Prompt card: floats in the upper middle of the screen, over the scene. Portaled to <body> so the
            scrolling dock can't clip it or re-anchor it (iOS WebKit didn't paint it from inside the dock). */}
        {phase !== "ready" &&
          floatTo(
          <div className="prompt-float fixed inset-x-0 z-20 flex justify-center px-3" role="region" aria-label={`${title}: prompt ${idx + 1} of ${prompts.length}`}>
            <div
              ref={cardRef}
              className={`prompt-card relative flex w-full flex-col rounded-md border-2 border-ink px-5 py-4 transition-colors duration-300 sm:px-7 sm:py-5 ${revealing ? "max-w-md bg-surface/90 sm:bg-surface/45 sm:backdrop-blur-[2px]" : "max-w-xl bg-surface"} ${urgent ? "urgent-border" : ""}`}
              style={{
                boxShadow: revealing && t && current.tier >= 60 ? `3px 3px 0 var(--shadow), 0 0 0 3px ${t.color}66, 0 0 28px ${t.color}55` : "3px 3px 0 var(--shadow)",
                borderColor: revealing && t && current.tier >= 60 ? t.color : undefined,
              }}
            >
              <div className="prompt-head flex shrink-0 items-center justify-between gap-3">
                <span className="prompt-count font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
                  {!revealing && (
                    <>
                      Prompt {idx + 1} of {prompts.length}
                      {ghost ? ` · vs ${fmt(ghostScore)}` : ""}
                    </>
                  )}
                </span>
                <button
                  className="focusable -mr-2 rounded p-0.5 text-muted hover:text-ink"
                  onClick={revealing ? advance : onQuit}
                  aria-label={revealing ? "Next prompt" : "Quit run"}
                >
                  <X size={18} />
                </button>
              </div>
              {/* Takes the room the card has; the prompt's text shrinks to fit it (useFitText) before it ever scrolls. */}
              <div ref={fitRef} className="prompt-body min-h-0 overflow-y-auto">
              <AnimatePresence mode="wait">
                {revealing ? (
                  <motion.div
                    key={`result-${idx}`}
                    className="flex flex-col items-center text-center"
                    role="status"
                    aria-live="polite"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 18 }}
                  >
                    <motion.p
                      className="max-w-full text-balance break-words font-mono text-[clamp(1.05rem,5.4vw,1.5rem)] font-extrabold uppercase leading-tight tracking-[0.12em] sm:text-3xl sm:tracking-[0.25em]"
                      initial={reduce ? false : { scale: 1.7, opacity: 0, rotate: -4 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 520, damping: current.tier >= 85 ? 12 : 17 }}
                    >
                      <span aria-hidden>{t.emoji} </span>
                      {t.label}
                    </motion.p>
                    <p className="mt-2 font-mono text-base font-bold sm:text-lg">
                      {current.timedOut && !current.answer ? "Time's up" : `“${prettyName(current.entityName ?? current.answer)}”`}
                    </p>
                    <p className="mt-3 font-mono text-xs font-extrabold uppercase tracking-wider sm:text-base sm:tracking-widest">
                      +{current.total} pts · climb {climbedThisRound} ft
                    </p>
                    {current.timedOut && (
                      <p className="mt-2 max-w-md font-mono text-xs font-medium tracking-wide text-muted">Nothing locked in before the clock ran out.</p>
                    )}
                    {current.ghost && ghost && (
                      <p className="mt-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
                        {ghost.persona.handle}: {current.ghost.entityName ?? "whiffed"} (+{current.ghost.total})
                      </p>
                    )}
                  </motion.div>
                ) : (
                  <motion.div key={prompt.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                    <h2 id="prompt-text" className="mt-2 font-mono text-xl font-extrabold leading-snug tracking-wide sm:text-3xl">{prompt.text}</h2>
                    <p className="prompt-hint mt-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">▲ rarer answers climb higher ▲</p>
                  </motion.div>
                )}
              </AnimatePresence>
              </div>
            </div>
          </div>
        )}

        {phase === "ready" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-display text-lg font-black leading-tight sm:text-xl">
                {prompts.length} prompts · {ROUND_SECONDS} seconds each
              </p>
              <p className="text-xs font-medium text-muted">Rarer answers climb higher.</p>
            </div>
            <button className="btn btn-gold px-6" onClick={beginRound} autoFocus>
              Start <span className="kbd">Enter</span>
            </button>
          </div>
        ) : (
          <>

            {/* The input stays mounted (and focused) through the reveal so mobile keyboards stay up; it's just
                visually swapped out for the Climb button in the exact same spot, instead of the button
                appearing in its own block above a collapsed row (which read as a layout jump). */}
            <div className="relative">
              {revealing && (
                <motion.div className="flex justify-center" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
                  <button className="dock-climb btn btn-gold px-8 py-4 font-mono text-lg font-black uppercase tracking-[0.18em] sm:px-10 sm:tracking-[0.25em]" onClick={advance}>
                    {isLast ? "See results" : "Climb ▲"} <span className="kbd">Enter</span>
                  </button>
                </motion.div>
              )}
            <div className={showInput ? "flex items-center gap-2 sm:gap-3" : "pointer-events-none invisible absolute inset-0 flex items-center gap-2 sm:gap-3"}>
              <ClockDial secs={secs} pct={pct} urgent={urgent} />
              <label className="sr-only" htmlFor="answer">
                Your answer
              </label>
              <input
                id="answer"
                ref={inputRef}
                aria-describedby="prompt-text"
                className="dock-input min-w-0 flex-1 rounded-md border-2 border-ink bg-surface px-3 py-3 font-mono text-base font-bold outline-none placeholder:font-mono placeholder:text-sm placeholder:font-bold placeholder:uppercase placeholder:tracking-widest placeholder:text-muted focus:border-gold"
                value={value}
                onChange={(e) => {
                  if (phase !== "active") return;
                  setValue(e.target.value);
                  keyClick();
                }}
                onKeyDown={onInputKey}
                readOnly={phase !== "active" || !!checking}
                placeholder={miss ? "Try again…" : "Type an answer…"}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="send"
                inputMode="text"
                name="berkrillion-answer"
                data-1p-ignore
                data-lpignore="true"
                aria-disabled={phase !== "active"}
              />
              <button className="dock-go btn btn-gold px-6 py-3 font-mono tracking-widest" disabled={phase !== "active" || !value.trim() || !!checking} onClick={() => guess(value)} aria-label="Lock in answer">
                GO
              </button>
            </div>
            </div>
            {showInput && (
              <div className="h-2 overflow-hidden rounded-md border-2 border-ink bg-canvas" role="timer" aria-label={`${secs} seconds left`}>
                <div className="h-full" style={{ width: `${pct}%`, background: urgent ? "var(--crimson)" : "var(--gold)" }} />
              </div>
            )}
            {/* fixed-height slot under the input, so the message appears without pushing the input up */}
            {showInput && (
              <div className="dock-slot -mt-1 flex h-10 items-center overflow-hidden pr-1">
                {phase === "active" && checking && <CheckingLive compact />}
                {phase === "active" && !checking && miss && <MissFeedback key={shakeKey} miss={miss} onFill={fillSuggestion} compact />}
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2 sm:gap-3" aria-label={title}>
      {urgent && flashKey > 0 && floatTo(<div key={flashKey} className="vignette-flash" aria-hidden />)}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-black leading-tight sm:text-lg">{title}</p>
          <p className="hidden truncate text-xs font-semibold text-muted sm:block">{subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="text-right">
            <p className="font-mono text-xl font-extrabold leading-none">{fmt(score)}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {ghost ? `vs ${fmt(ghostScore)}` : "points"}
            </p>
          </div>
          <button className="btn btn-icon" onClick={onQuit} aria-label="Quit run">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* round pips */}
      <ol className="flex gap-1.5" aria-label={`Prompt ${idx + 1} of ${prompts.length}`}>
        {prompts.map((p, i) => {
          const r = results[i];
          return (
            <li
              key={p.id}
              className={`flex h-5 flex-1 items-center text-xs sm:h-7 sm:text-sm justify-center rounded-md border-2 border-ink ${i === idx ? "bg-gold" : "bg-surface"}`}
            >
              {r ? (
                <span aria-label={`${r.total} points`}>{r.tier === 0 ? "❌" : tierInfo(r.tier).emoji}</span>
              ) : (
                <span className="font-mono text-[11px] font-bold text-muted">{i + 1}</span>
              )}
            </li>
          );
        })}
      </ol>

      {phase === "ready" ? (
        <div className="card p-5 text-center sm:p-8">
          <p className="font-display text-2xl font-black sm:text-3xl">{prompts.length} prompts. 25 seconds each.</p>
          <p className="mx-auto mt-2 max-w-md text-sm font-medium text-muted">
            The clock starts as soon as the prompt appears. Name the most obscure answer that still counts.
          </p>
          {ghost && (
            <p className="mx-auto mt-3 max-w-md rounded-lg border-2 border-ink bg-canvas p-2 text-sm font-semibold">
              Rival: <span className="font-mono">{ghost.persona.handle}</span> ({fmt(ghost.mmr)} MMR)
              <span className="block text-xs font-medium text-muted">{ghost.persona.blurb}</span>
            </p>
          )}
          <button className="btn btn-gold mt-5 px-8 text-base" onClick={beginRound} autoFocus>
            Start <span className="kbd">Enter</span>
          </button>
        </div>
      ) : (
        <>
          {/* clock */}
          <div className="card px-3 py-2 sm:p-3">
            <div className="flex items-center justify-between gap-3">
              <span className={`font-mono text-2xl font-extrabold leading-none sm:text-4xl ${urgent ? "urgent" : ""}`} aria-live="off">
                {remaining.toFixed(1)}
                <span className="text-base">s</span>
              </span>
              {phase === "active" ? null : (
                <span className="pill bg-surface">Locked</span>
              )}
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-canvas sm:mt-2" role="timer" aria-label={`${Math.ceil(remaining)} seconds left`}>
              <div
                className="h-full"
                style={{
                  width: `${(remaining / ROUND_SECONDS) * 100}%`,
                  background: urgent ? "var(--crimson)" : remaining > 13 ? "var(--moss)" : "var(--gold)",
                }}
              />
            </div>
          </div>

          {/* prompt */}
          <AnimatePresence mode="wait">
            <motion.div
              key={prompt.id}
              className="card p-3 sm:p-5"
              initial={{ rotateX: -70, opacity: 0 }}
              animate={{ rotateX: 0, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 18 }}
              style={{ transformPerspective: 900 }}
            >
              <span className="pill bg-blue text-white">{CATEGORY_LABEL[prompt.category] ?? prompt.category}</span>
              <h2 className="mt-1.5 font-display text-xl font-black leading-[1.15] sm:mt-2 sm:text-3xl">{prompt.text}</h2>
            </motion.div>
          </AnimatePresence>

          {/* The input stays mounted (and focused) through the reveal so mobile keyboards stay up. */}
          <div className={showInput ? "" : "h-0 overflow-hidden opacity-0"}>
            <label className="sr-only" htmlFor="answer">
              Your answer
            </label>
            <div className="flex gap-2">
              <input
                id="answer"
                ref={inputRef}
                className="focusable min-w-0 flex-1 rounded-lg border-2 border-ink bg-surface px-3 py-2.5 font-display text-lg font-bold sm:py-3 sm:text-xl placeholder:font-sans placeholder:text-base placeholder:font-semibold placeholder:text-muted"
                style={{ boxShadow: "4px 4px 0 var(--shadow)" }}
                value={value}
                onChange={(e) => {
                  if (phase !== "active") return;
                  setValue(e.target.value);
                  keyClick();
                }}
                onKeyDown={onInputKey}
                readOnly={phase !== "active" || !!checking}
                placeholder={miss ? "Try again" : "Type your deepest cut"}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="send"
                inputMode="text"
                name="berkrillion-answer"
                data-1p-ignore
                data-lpignore="true"
                aria-disabled={phase !== "active"}
              />
              <button
                className="btn btn-gold"
                disabled={phase !== "active" || !value.trim() || !!checking}
                onClick={() => guess(value)}
                aria-label="Lock in answer"
              >
                <CornerDownLeft size={18} />
                <span className="hidden sm:inline">Lock in</span>
              </button>
            </div>
          </div>

          {phase === "active" && checking && <CheckingLive />}
          {phase === "active" && !checking && miss && <MissFeedback key={shakeKey} miss={miss} onFill={fillSuggestion} />}

          {phase === "reveal" && current && (
            <RevealOverlay
              date={date}
              prompt={prompt}
              result={current}
              ghostHandle={ghost?.persona.handle}
              isLast={idx + 1 >= prompts.length}
              autoMs={REVEAL_MS}
              paused={paused}
              onPause={setPaused}
              onNext={advance}
            />
          )}
        </>
      )}
    </section>
  );
}

/** Shown while a guess is checked live (the clock is paused). */
function CheckingLive({ compact = false }: { compact?: boolean }) {
  return (
    <p className={`${compact ? "dock-note text-base" : "text-lg"} animate-pulse font-black text-muted`} role="status" aria-live="polite">
      Checking answer…
    </p>
  );
}

/** Feedback under the input after a guess that didn't send. */
function MissFeedback({ miss, onFill, compact = false }: { miss: Miss; onFill: () => void; compact?: boolean }) {
  const text = compact ? "text-xs" : "text-sm";
  // The docked climb gives this one fixed-height line, so nothing wraps there: long names and guesses are cut with "…".
  return (
    <div className={`miss-shake flex items-center gap-2 ${compact ? "min-w-0 max-w-full" : "flex-wrap"}`} role="status" aria-live="polite">
      {miss.suggestion ? (
        <>
          <p className={`${text} font-semibold ${compact ? "hidden shrink-0 sm:block" : ""}`}>Not quite an exact answer.</p>
          <button type="button" className={`btn ${compact ? "btn-sm min-w-0" : ""} ${text}`} onClick={onFill}>
            <span className={compact ? "min-w-0 truncate" : ""}>
              Did you mean <span className="font-black">{miss.suggestion.name}</span>?
            </span>
            <span className="kbd hidden sm:inline">Enter to fill</span>
          </button>
        </>
      ) : compact ? (
        <p className={`dock-note flex min-w-0 ${text} font-semibold text-crimson`}>
          <span className="truncate">“{miss.typed}”</span>
          <span className="shrink-0">&nbsp;isn’t on the list. Keep trying!</span>
        </p>
      ) : (
        <p className={`${compact ? "text-base" : "text-lg"} font-black text-crimson`}>
          “{miss.typed}”? {missTauntFor(miss.typed)}
        </p>
      )}
    </div>
  );
}

/** Round countdown dial for the climb screen: a gold ring that empties as time runs out. */
function ClockDial({ secs, pct, urgent }: { secs: number; pct: number; urgent: boolean }) {
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <div
      className="dock-dial relative h-14 w-14 shrink-0 rounded-full border-2 border-ink bg-surface"
      style={{ boxShadow: "3px 3px 0 var(--shadow)" }}
      role="timer"
      aria-label={`${secs} seconds left`}
    >
      <svg viewBox="0 0 52 52" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="26" cy="26" r={R} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle
          cx="26"
          cy="26"
          r={R}
          fill="none"
          stroke={urgent ? "var(--crimson)" : "var(--gold)"}
          strokeWidth="4"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - pct / 100)}
          strokeLinecap="round"
        />
      </svg>
      <span className={`absolute inset-0 grid place-items-center font-mono text-lg font-extrabold ${urgent ? "urgent text-crimson" : ""}`}>{secs}</span>
    </div>
  );
}
