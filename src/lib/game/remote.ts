"use client";
/**
 * The browser's side of the answer lists, which stay on the server (src/lib/daily/serve.ts):
 * a day's prompts without answers, one guess at a time, and a finished round's reveal.
 */
import { useEffect, useState } from "react";
import type { Question, Tier } from "@/data/schema";
import type { CrowdBar } from "./resolver";

export type GuessVerdict =
  | { kind: "match"; entity: { name: string; pts: Tier; note: string } }
  | { kind: "suggest"; name: string }
  | { kind: "miss" };

export interface Reveal {
  bars: CrowdBar[];
  gems: { name: string; note: string }[];
}

const promptCache = new Map<string, Promise<Question[]>>();

/** A day's prompts (cached). Rejects when the day can't be played or the network fails. */
export function fetchPrompts(date: string): Promise<Question[]> {
  let p = promptCache.get(date);
  if (!p) {
    p = fetch(`/api/prompts?date=${encodeURIComponent(date)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`prompts ${r.status}`);
        return ((await r.json()) as { prompts: Question[] }).prompts;
      })
      .catch((err) => {
        promptCache.delete(date); // try again next time
        throw err;
      });
    promptCache.set(date, p);
  }
  return p;
}

/** Asks the server about one guess. A network failure counts as a miss, so the round goes on. */
export async function judgeRemote(date: string, promptId: string, answer: string): Promise<GuessVerdict> {
  try {
    const r = await fetch("/api/guess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, promptId, answer }),
      signal: AbortSignal.timeout(6000),
    });
    return r.ok ? ((await r.json()) as GuessVerdict) : { kind: "miss" };
  } catch {
    return { kind: "miss" };
  }
}

const revealCache = new Map<string, Promise<Reveal>>();
const EMPTY: Reveal = { bars: [], gems: [] };

/** A round's reveal (cached). Call it as soon as the round ends so it's ready when the card shows. */
export function fetchReveal(date: string, promptId: string): Promise<Reveal> {
  const key = `${date}|${promptId}`;
  let p = revealCache.get(key);
  if (!p) {
    p = fetch(`/api/reveal?date=${encodeURIComponent(date)}&promptId=${encodeURIComponent(promptId)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as Reveal) : EMPTY))
      .catch(() => {
        revealCache.delete(key);
        return EMPTY;
      });
    revealCache.set(key, p);
  }
  return p;
}

/** The reveals for some prompts of a day, keyed by prompt id; empty until they arrive. */
export function useReveals(date: string, promptIds: string[]): Record<string, Reveal> {
  const [reveals, setReveals] = useState<Record<string, Reveal>>({});
  const key = promptIds.join(",");
  useEffect(() => {
    let live = true;
    for (const id of promptIds) {
      void fetchReveal(date, id).then((r) => {
        if (live) setReveals((prev) => ({ ...prev, [id]: r }));
      });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, key]);
  return reveals;
}
