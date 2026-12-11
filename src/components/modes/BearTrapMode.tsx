"use client";

import { motion } from "framer-motion";
import { Minus, Plus, Shuffle, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Prompt } from "@/data/schema";
import { matchLocal } from "@/lib/game/resolver";
import { buzz, fanfare, heartbeat, keyClick, tierChime } from "@/lib/sound";
import { useGameStore } from "@/store/useGameStore";
import { CATEGORY_LABEL } from "@/components/game/GameArena";

const START_FUSE = 12;
const MIN_FUSE = 5;
const FUSE_STEP = 0.5;
const LIVES = 3;

interface Player {
  name: string;
  lives: number;
}

type Stage = "setup" | "handoff" | "live" | "over";

interface Feedback {
  ok: boolean;
  text: string;
}

export default function BearTrapMode({ prompts, onExit }: { prompts: Prompt[]; onExit: () => void }) {
  const recordBearTrap = useGameStore((s) => s.recordBearTrap);
  const [stage, setStage] = useState<Stage>("setup");
  const [names, setNames] = useState<string[]>(["Bear 1", "Bear 2"]);
  const [prompt, setPrompt] = useState<Prompt>(() => prompts[Math.floor(Math.random() * prompts.length)]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [turn, setTurn] = useState(0);
  const [used, setUsed] = useState<{ name: string; by: string }[]>([]);
  const [fuse, setFuse] = useState(START_FUSE);
  const [left, setLeft] = useState(START_FUSE);
  const [value, setValue] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const startRef = useRef(0);
  const gateRef = useRef(0);
  const beatRef = useRef(99);
  const stageRef = useRef<Stage>("setup");
  stageRef.current = stage;

  const reroll = () => setPrompt(prompts[Math.floor(Math.random() * prompts.length)]);

  const startGame = () => {
    setPlayers(names.map((n, i) => ({ name: n.trim() || `Bear ${i + 1}`, lives: LIVES })));
    setTurn(0);
    setUsed([]);
    setFuse(START_FUSE);
    setFeedback(null);
    gateRef.current = performance.now();
    setStage("handoff");
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
  };

  const light = useCallback(() => {
    if (stageRef.current !== "handoff" || performance.now() - gateRef.current < 280) return;
    setValue("");
    setLeft(fuse);
    beatRef.current = 99;
    startRef.current = performance.now();
    stageRef.current = "live";
    setStage("live");
    inputRef.current?.focus({ preventScroll: true });
  }, [fuse]);

  const resolveTurn = useCallback(
    (raw: string, timedOut: boolean) => {
      if (stageRef.current !== "live") return;
      const me = players[turn];
      const local = timedOut ? null : matchLocal(prompt, raw);
      // Bear Trap has no "Did you mean?" step, so only exact names and aliases count.
      const match = local?.via === "exact" ? local : null;
      const repeat = match ? used.find((u) => u.name === match.entity.name) : undefined;
      let next = players;
      let fb: Feedback;
      let nextFuse = fuse;

      if (match && !repeat) {
        setUsed([...used, { name: match.entity.name, by: me.name }]);
        nextFuse = Math.max(MIN_FUSE, fuse - FUSE_STEP);
        fb = { ok: true, text: `${me.name} named ${match.entity.name}. ${match.entity.note}` };
        tierChime(match.entity.pts);
      } else {
        next = players.map((p, i) => (i === turn ? { ...p, lives: p.lives - 1 } : p));
        const why = timedOut
          ? "the fuse burned out"
          : repeat
            ? `${repeat.name} was already named by ${repeat.by}`
            : `“${raw.trim()}” is not on the map`;
        const gone = next[turn].lives <= 0;
        fb = { ok: false, text: `${me.name} loses a life: ${why}.${gone ? ` ${me.name} is out.` : ""}` };
        buzz();
      }

      setPlayers(next);
      setFuse(nextFuse);
      setFeedback(fb);
      setValue("");
      const alive = next.filter((p) => p.lives > 0);
      if (alive.length <= 1) {
        stageRef.current = "over";
        setStage("over");
        recordBearTrap();
        fanfare();
        return;
      }
      let n = (turn + 1) % next.length;
      while (next[n].lives <= 0) n = (n + 1) % next.length;
      setTurn(n);
      gateRef.current = performance.now();
      stageRef.current = "handoff";
      setStage("handoff");
    },
    [players, turn, prompt, used, fuse, recordBearTrap],
  );

  useEffect(() => {
    if (stage !== "live") return;
    const id = window.setInterval(() => {
      const l = Math.max(0, fuse - (performance.now() - startRef.current) / 1000);
      setLeft(l);
      if (l <= 4 && Math.ceil(l) < beatRef.current && l > 0) {
        beatRef.current = Math.ceil(l);
        heartbeat();
      }
      if (l <= 0) resolveTurn("", true);
    }, 50);
    return () => window.clearInterval(id);
  }, [stage, fuse, resolveTurn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.target === inputRef.current) return;
      if (e.target instanceof HTMLButtonElement) return;
      if (stageRef.current === "handoff") light();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [light]);

  const winner = players.find((p) => p.lives > 0);

  if (stage === "setup") {
    return (
      <section className="card mx-auto w-full max-w-xl p-5" aria-label="Bear Trap setup">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-black">Bear Trap</h2>
            <p className="mt-1 text-sm font-medium text-muted">
              Pass-and-play survival. Everyone answers the same prompt in turn under a shrinking fuse. Miss, repeat an
              answer, or time out and you lose one of three Bear Lives. Last Bear standing wins.
            </p>
          </div>
          <button className="btn btn-icon shrink-0" onClick={onExit} aria-label="Back to home">
            <X size={18} />
          </button>
        </div>

        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            startGame();
          }}
        >
          <div className="flex items-center gap-3">
            <span className="text-sm font-extrabold">Players</span>
            <button type="button" className="btn btn-icon" disabled={names.length <= 2} onClick={() => setNames(names.slice(0, -1))} aria-label="Remove a player">
              <Minus size={16} />
            </button>
            <span className="w-6 text-center font-mono text-xl font-extrabold">{names.length}</span>
            <button type="button" className="btn btn-icon" disabled={names.length >= 8} onClick={() => setNames([...names, `Bear ${names.length + 1}`])} aria-label="Add a player">
              <Plus size={16} />
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {names.map((n, i) => (
              <input
                key={i}
                className="focusable rounded-lg border-2 border-ink bg-surface px-3 py-2 text-base font-bold"
                value={n}
                maxLength={16}
                aria-label={`Player ${i + 1} name`}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
              />
            ))}
          </div>
          <div className="rounded-lg border-2 border-ink bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="pill bg-blue text-white">{CATEGORY_LABEL[prompt.category]}</span>
              <button type="button" className="btn btn-sm" onClick={reroll}>
                <Shuffle size={14} /> New prompt
              </button>
            </div>
            <p className="mt-2 font-display text-xl font-black leading-tight">{prompt.text}</p>
          </div>
          <button type="submit" className="btn btn-gold text-base" autoFocus>
            Set the trap <span className="kbd">Enter</span>
          </button>
        </form>
      </section>
    );
  }

  const me = players[turn];
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-3" aria-label="Bear Trap">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-lg font-black">Bear Trap</p>
        <button className="btn btn-icon" onClick={onExit} aria-label="Quit Bear Trap">
          <X size={18} />
        </button>
      </div>

      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {players.map((p, i) => (
          <li
            key={i}
            className={`rounded-lg border-2 px-2 py-1 ${p.lives <= 0 ? "border-line opacity-45" : i === turn && stage !== "over" ? "border-ink bg-gold" : "border-ink bg-surface"}`}
            style={i === turn && stage !== "over" ? { color: "#18181B" } : undefined}
          >
            <p className="truncate text-xs font-extrabold">{p.name}</p>
            <p className="text-sm leading-none" aria-label={`${Math.max(0, p.lives)} lives`}>
              {p.lives > 0 ? "🐻".repeat(p.lives) : "💀"}
            </p>
          </li>
        ))}
      </ul>

      <div className="card p-4">
        <span className="pill bg-blue text-white">{CATEGORY_LABEL[prompt.category]}</span>
        <h2 className="mt-2 font-display text-2xl font-black leading-tight">{prompt.text}</h2>
      </div>

      {feedback && (
        <motion.p
          key={feedback.text}
          className="rounded-lg border-2 border-ink px-3 py-2 text-sm font-bold"
          style={{ background: feedback.ok ? "color-mix(in srgb, var(--moss) 22%, var(--surface))" : "color-mix(in srgb, var(--crimson) 20%, var(--surface))" }}
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          role="status"
        >
          {feedback.ok ? "✅ " : "💥 "}
          {feedback.text}
        </motion.p>
      )}

      {stage === "over" ? (
        <div className="card p-5 text-center">
          <p className="text-4xl" aria-hidden>
            🐻
          </p>
          <p className="font-display text-3xl font-black">{winner ? `${winner.name} is the last Bear standing` : "Nobody survived"}</p>
          <p className="mt-1 text-sm font-semibold text-muted">{used.length} answers named before the trap closed.</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              className="btn btn-gold"
              autoFocus
              onClick={() => {
                reroll();
                setStage("setup");
              }}
            >
              Rematch
            </button>
            <button className="btn" onClick={onExit}>
              Home
            </button>
          </div>
        </div>
      ) : (
        <div className="card p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-extrabold">
              {stage === "handoff" ? `Pass to ${me.name}` : `${me.name}, go`}
            </p>
            <span className={`font-mono text-2xl font-extrabold ${stage === "live" && left <= 4 ? "urgent" : ""}`}>
              {(stage === "live" ? left : fuse).toFixed(1)}s
            </span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full border-2 border-ink bg-canvas">
            <div className="h-full" style={{ width: `${((stage === "live" ? left : fuse) / START_FUSE) * 100}%`, background: left <= 4 && stage === "live" ? "var(--crimson)" : "var(--gold)" }} />
          </div>
          <div className="mt-3 flex gap-2">
            <input
              ref={inputRef}
              className="focusable min-w-0 flex-1 rounded-lg border-2 border-ink bg-surface px-3 py-2.5 font-display text-lg font-bold placeholder:font-sans placeholder:text-sm placeholder:font-semibold placeholder:text-muted"
              value={value}
              readOnly={stage !== "live"}
              placeholder={stage === "handoff" ? `${me.name}: press Enter to light the fuse` : "Name one nobody has said"}
              aria-label={`${me.name}'s answer`}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="send"
              onChange={(e) => {
                if (stage !== "live") return;
                setValue(e.target.value);
                keyClick();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.repeat) return;
                e.preventDefault();
                if (stage === "handoff") light();
                else if (stage === "live" && value.trim()) resolveTurn(value, false);
              }}
            />
            {stage === "handoff" ? (
              <button className="btn btn-gold" onClick={light}>
                Light it
              </button>
            ) : (
              <button className="btn btn-gold" disabled={!value.trim()} onClick={() => resolveTurn(value, false)}>
                Lock in
              </button>
            )}
          </div>
          <p className="mt-2 text-xs font-medium text-muted">
            Fuse shrinks {FUSE_STEP}s after every good answer, down to {MIN_FUSE}s. Local dictionary only in this mode.
          </p>
        </div>
      )}

      {used.length > 0 && (
        <div>
          <p className="mb-1 text-[10px] font-extrabold uppercase tracking-widest text-muted">Already named ({used.length})</p>
          <ul className="flex flex-wrap gap-1.5">
            {used.map((u) => (
              <li key={u.name} className="rounded-md border-2 border-line bg-surface px-2 py-0.5 text-xs font-semibold">
                {u.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
