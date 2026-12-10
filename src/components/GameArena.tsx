"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, Lock, X, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Entity, Prompt } from "@/data/schema";
import { ghostTurn, type GhostMatch } from "@/lib/ranked";
import { judgeGuess } from "@/lib/judge";
import { READ_LOCK_SECONDS, ROUND_SECONDS, scoreRound, speedBonus, tierInfo, type RoundResult } from "@/lib/resolver";
import { heartbeat, keyClick, tick, tierChime } from "@/lib/sound";
import RevealOverlay from "./RevealOverlay";
import { fmt } from "./ui";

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

type Phase = "ready" | "read" | "active" | "reveal";

/** The last wrong guess this round, and the answer it was probably aiming at. */
interface Miss {
  typed: string;
  suggestion: Entity | null;
}
const REVEAL_MS = 2200;

interface Props {
  title: string;
  subtitle: string;
  prompts: Prompt[];
  ghost?: GhostMatch;
  onScore: (score: number) => void;
  onFinish: (results: RoundResult[]) => void;
  onQuit: () => void;
  /** "dock": compact single-card layout for the bottom of the Campanile climb screen. */
  variant?: "full" | "dock";
}

export default function GameArena({ title, subtitle, prompts, ghost, onScore, onFinish, onQuit, variant = "full" }: Props) {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("ready");
  const [value, setValue] = useState("");
  const [remaining, setRemaining] = useState(ROUND_SECONDS);
  const [readLeft, setReadLeft] = useState(READ_LOCK_SECONDS);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [paused, setPaused] = useState(false);
  const [miss, setMiss] = useState<Miss | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const startRef = useRef(0);
  const revealAtRef = useRef(0);
  const mountedAtRef = useRef(0);
  const resultsRef = useRef<RoundResult[]>([]);
  const lastBeatRef = useRef(99);
  const phaseRef = useRef<Phase>("ready");
  phaseRef.current = phase;

  const prompt = prompts[idx];
  const score = results.reduce((acc, r) => acc + r.total, 0);
  const ghostScore = results.reduce((acc, r) => acc + (r.ghost?.total ?? 0), 0);
  const current = results[idx];

  const beginRound = useCallback(() => {
    setValue("");
    setMiss(null);
    setRemaining(ROUND_SECONDS);
    setReadLeft(READ_LOCK_SECONDS);
    setPaused(false);
    lastBeatRef.current = 99;
    startRef.current = performance.now();
    setPhase("read");
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  /** Ends the round: with the matched answer, or with nothing when the clock ran out. */
  const finishRound = useCallback(
    (answer: string, entity: Entity | null, timedOut: boolean) => {
      if (phaseRef.current !== "active") return;
      const elapsed = Math.min(ROUND_SECONDS, (performance.now() - startRef.current) / 1000);
      const tier = entity?.pts ?? 0;
      const scored = scoreRound(tier, elapsed);
      const result: RoundResult = {
        promptId: prompt.id,
        answer,
        entityName: entity?.name ?? null,
        note: entity?.note ?? null,
        tier,
        ...scored,
        elapsed: Math.round(elapsed * 10) / 10,
        timedOut,
        viaArbiter: false,
        ghost: ghost ? ghostTurn(ghost, prompt) : undefined,
      };
      tierChime(tier);
      revealAtRef.current = performance.now();
      const next = [...resultsRef.current, result];
      resultsRef.current = next;
      setResults(next);
      onScore(next.reduce((acc, r) => acc + r.total, 0));
      phaseRef.current = "reveal";
      setPhase("reveal");
    },
    [prompt, ghost, onScore],
  );

  /**
   * Exact answers send instantly. A near-miss never sends on its own: it asks "Did you mean X?" and
   * keeps the guess in the box. A plain miss clears the box so the player can try again.
   */
  const guess = useCallback(
    (raw: string) => {
      if (phaseRef.current !== "active") return;
      const typed = raw.trim();
      if (!typed) return;
      const verdict = judgeGuess(prompt, typed);
      if (verdict.kind === "match") {
        finishRound(typed, verdict.entity, false);
        return;
      }
      setMiss({ typed, suggestion: verdict.kind === "suggest" ? verdict.entity : null });
      if (verdict.kind === "miss") setValue("");
      setShakeKey((k) => k + 1);
      inputRef.current?.focus({ preventScroll: true });
    },
    [prompt, finishRound],
  );

  /** Tab (or tapping the chip) puts the suggested answer in the box; Enter then sends it. */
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
    setIdx(idx + 1);
    beginRound();
  }, [idx, prompts.length, results, onFinish, beginRound]);

  /* 2.5s read lock, then the 25.0s clock. Timestamps, not tick counts, so it never drifts. */
  useEffect(() => {
    if (phase !== "read" && phase !== "active") return;
    const id = window.setInterval(() => {
      const el = (performance.now() - startRef.current) / 1000;
      if (phaseRef.current === "read") {
        const left = READ_LOCK_SECONDS - el;
        if (left <= 0) {
          startRef.current = performance.now();
          phaseRef.current = "active";
          setPhase("active");
          tick();
          inputRef.current?.focus({ preventScroll: true });
        } else setReadLeft(left);
        return;
      }
      const left = Math.max(0, ROUND_SECONDS - el);
      setRemaining(left);
      if (left <= 5 && Math.ceil(left) < lastBeatRef.current && left > 0) {
        lastBeatRef.current = Math.ceil(left);
        heartbeat();
      }
      if (left <= 0) finishRound(miss?.typed ?? "", null, true);
    }, 50);
    return () => window.clearInterval(id);
  }, [phase, finishRound, miss]);

  /* Reveal auto-advance. */
  useEffect(() => {
    if (phase !== "reveal" || paused) return;
    const id = window.setTimeout(advance, REVEAL_MS);
    return () => window.clearTimeout(id);
  }, [phase, paused, advance]);

  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);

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
    if (e.key === "Tab" && phase === "active" && miss?.suggestion) {
      e.preventDefault();
      fillSuggestion();
      return;
    }
    if (e.key !== "Enter" || e.repeat) return;
    e.preventDefault();
    if (phase === "active" && value.trim()) guess(value);
    else if (phase === "reveal") advance();
  };

  const liveElapsed = ROUND_SECONDS - remaining;
  const live = speedBonus(liveElapsed);
  const urgent = phase === "active" && remaining <= 5;
  const showInput = phase === "read" || phase === "active";

  if (variant === "dock") {
    const t = current ? tierInfo(current.tier) : null;
    const pct = phase === "read" ? 100 : (remaining / ROUND_SECONDS) * 100;
    const isLast = idx + 1 >= prompts.length;
    return (
      <section className="flex flex-col gap-2" aria-label={title}>
        {/* header: prompt count, score, clock, quit */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-crimson">
            {phase === "ready" ? title : `Prompt ${idx + 1} of ${prompts.length}`}
          </span>
          <span className="flex items-center gap-3">
            <span className="font-mono text-xs font-bold text-muted">
              <span className="text-ink">{fmt(score)}</span> pts{ghost ? ` · vs ${fmt(ghostScore)}` : ""}
            </span>
            {phase !== "ready" && (
              <span className={`w-[2ch] text-right font-mono text-lg font-extrabold leading-none ${urgent ? "urgent text-crimson" : ""}`} aria-live="off">
                {phase === "read" ? ROUND_SECONDS : Math.ceil(remaining)}
              </span>
            )}
            <button className="focusable rounded p-0.5 text-muted hover:text-ink" onClick={onQuit} aria-label="Quit run">
              <X size={16} />
            </button>
          </span>
        </div>

        {phase === "ready" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-display text-lg font-black leading-tight sm:text-xl">
                {prompts.length} prompts · {ROUND_SECONDS} seconds each
              </p>
              <p className="text-xs font-medium text-muted">Rarer answers climb higher. Lock in early for a speed bonus.</p>
            </div>
            <button className="btn btn-gold px-6" onClick={beginRound} autoFocus>
              Start <span className="kbd">Enter</span>
            </button>
          </div>
        ) : (
          <>
            <AnimatePresence mode="wait">
              <motion.h2
                key={prompt.id}
                className="font-display text-lg font-black leading-snug sm:text-2xl"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {prompt.text}
              </motion.h2>
            </AnimatePresence>

            <div className="h-1.5 overflow-hidden rounded-full bg-line" role="timer" aria-label={`${Math.ceil(remaining)} seconds left`}>
              <div className="h-full" style={{ width: `${pct}%`, background: urgent ? "var(--crimson)" : remaining > 13 ? "var(--moss)" : "var(--gold)" }} />
            </div>

            {phase === "reveal" && current && t && (
              <motion.button
                type="button"
                className="focusable flex w-full items-center gap-3 rounded-lg border-2 border-ink bg-surface p-2 text-left"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onClick={advance}
              >
                <span className="shrink-0 rounded-md border-2 border-ink px-2 py-1 text-center" style={{ background: t.color, color: t.ink }}>
                  <span className="block text-lg leading-none" aria-hidden>
                    {t.emoji}
                  </span>
                  <span className="block text-[9px] font-black uppercase tracking-wider">{t.label}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-base font-black">
                    {current.entityName ?? (current.timedOut ? "Time's up" : `“${current.answer}”`)}
                  </span>
                  <span className="block truncate text-xs font-medium text-muted">
                    {current.note ?? (current.timedOut ? "Nothing locked in before the clock ran out." : "Not on the list for this prompt.")}
                  </span>
                  {current.ghost && ghost && (
                    <span className="block truncate text-[11px] font-bold">
                      {ghost.persona.handle}: {current.ghost.entityName ?? "whiffed"} (+{current.ghost.total})
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-xl font-extrabold leading-none">+{current.total}</span>
                  <span className="mt-1 block text-[10px] font-bold text-muted">
                    {paused ? "Paused · " : ""}
                    {isLast ? "Results" : "Next"} ⏎
                  </span>
                </span>
              </motion.button>
            )}

            {/* The input stays mounted (and focused) through the reveal so mobile keyboards stay up. */}
            <div className={showInput ? "flex gap-2" : "h-0 overflow-hidden opacity-0"}>
              <label className="sr-only" htmlFor="answer">
                Your answer
              </label>
              <input
                id="answer"
                ref={inputRef}
                className="focusable min-w-0 flex-1 rounded-lg border-2 border-ink bg-surface px-3 py-2 font-display text-lg font-bold placeholder:font-sans placeholder:text-base placeholder:font-semibold placeholder:text-muted"
                value={value}
                onChange={(e) => {
                  if (phase !== "active") return;
                  setValue(e.target.value);
                  keyClick();
                }}
                onKeyDown={onInputKey}
                readOnly={phase !== "active"}
                placeholder={phase === "read" ? `Read carefully… ${readLeft.toFixed(1)}` : miss ? "Try again…" : "Type an answer…"}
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
              <button className="btn btn-gold px-5" disabled={phase !== "active" || !value.trim()} onClick={() => guess(value)} aria-label="Lock in answer">
                GO
              </button>
            </div>
            {phase === "active" && miss && <MissFeedback key={shakeKey} miss={miss} onFill={fillSuggestion} compact />}
            {phase === "active" && !miss && live.mult > 1 && (
              <p className="-mt-1 flex items-center gap-1 text-[11px] font-bold text-muted">
                <Zap size={11} /> Lock in now for +{Math.round((live.mult - 1) * 100)}% · {live.label}
              </p>
            )}
          </>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2 sm:gap-3" aria-label={title}>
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
            You get 2.5 seconds to read, then the clock starts. Name the most obscure answer that still counts. Lock in
            early for a speed bonus.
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
                {phase === "read" ? ROUND_SECONDS.toFixed(1) : remaining.toFixed(1)}
                <span className="text-base">s</span>
              </span>
              {phase === "read" ? (
                <span className="pill bg-ink text-surface">
                  <Lock size={11} /> Read carefully… {readLeft.toFixed(1)}
                </span>
              ) : phase === "active" ? (
                <span className={`pill ${live.mult > 1 ? "bg-gold text-[#18181B]" : "bg-surface"}`}>
                  <Zap size={11} />
                  {live.mult > 1 ? `+${Math.round((live.mult - 1) * 100)}% ${live.label}` : live.label}
                </span>
              ) : (
                <span className="pill bg-surface">Locked</span>
              )}
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-canvas sm:mt-2" role="timer" aria-label={`${Math.ceil(remaining)} seconds left`}>
              <div
                className="h-full"
                style={{
                  width: `${phase === "read" ? 100 : (remaining / ROUND_SECONDS) * 100}%`,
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
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              style={{ transformPerspective: 900 }}
            >
              <span className="pill bg-blue text-white">{CATEGORY_LABEL[prompt.category] ?? prompt.category}</span>
              <h2 className="mt-1.5 font-display text-[1.2rem] font-black leading-[1.15] sm:mt-2 sm:text-3xl">{prompt.text}</h2>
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
                readOnly={phase !== "active"}
                placeholder={phase === "read" ? "READ CAREFULLY..." : miss ? "Try again" : "Type your deepest cut"}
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
                disabled={phase !== "active" || !value.trim()}
                onClick={() => guess(value)}
                aria-label="Lock in answer"
              >
                <CornerDownLeft size={18} />
                <span className="hidden sm:inline">Lock in</span>
              </button>
            </div>
          </div>

          {phase === "active" && miss && <MissFeedback key={shakeKey} miss={miss} onFill={fillSuggestion} />}

          {phase === "reveal" && current && (
            <RevealOverlay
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

/** Feedback under the input after a guess that didn't send. */
function MissFeedback({ miss, onFill, compact = false }: { miss: Miss; onFill: () => void; compact?: boolean }) {
  const text = compact ? "text-xs" : "text-sm";
  return (
    <div className={`miss-shake flex flex-wrap items-center gap-2 ${compact ? "-mt-1" : ""}`} role="status" aria-live="polite">
      {miss.suggestion ? (
        <>
          <p className={`${text} font-semibold`}>Not quite an exact answer.</p>
          <button type="button" className={`btn ${compact ? "btn-sm" : ""} ${text}`} onClick={onFill}>
            <span>
              Did you mean <span className="font-black">{miss.suggestion.name}</span>?
            </span>
            <span className="kbd hidden sm:inline">Tab to fill</span>
          </button>
        </>
      ) : (
        <p className={`${text} font-semibold text-crimson`}>“{miss.typed}” isn’t on the list. Keep trying!</p>
      )}
    </div>
  );
}
