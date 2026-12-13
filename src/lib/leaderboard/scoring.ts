import { addDays, LAUNCH_DATE, pacificDateKey } from "@/lib/daily/calendar";
import type { Prompt } from "@/data/schema";
import { liveCheckOf, liveKey, livePts } from "@/lib/game/live";
import { feetFor, matchLocal } from "@/lib/game/resolver";

/**
 * Server-side scoring for submitted climbs. The browser sends what was typed, never a score:
 * every round is re-scored here against that date's real prompts, so a faked score can't be saved.
 */

export const DEFAULT_NAME = "Anonymous Bear";
export const NAME_MAX = 20;
/** A climb started just before midnight can still be submitted for that day this long after. */
const GRACE_MINUTES = 15;

export interface SubmittedRound {
  answer: string;
  /** Set when the player took a "Did you mean …?" suggestion; checked against the prompt. */
  entityName: string | null;
}

export interface ScoredAnswer {
  promptId: string;
  typed: string;
  matched: string | null;
  pts: number;
  via: "bank" | "live" | "none";
}

export interface ScoredRun {
  answers: ScoredAnswer[];
  /** Points per round, in order. */
  tiers: number[];
  score: number;
  feet: number;
}

/** A guess a live check (Google Places or Wikidata) confirmed, from answer_checks, keyed by liveApprovalKey(). */
export interface LiveApproval {
  /** Set when the confirmed answer is already on the list under this name: it scores as that answer. */
  entityName: string | null;
}

export const liveApprovalKey = (promptId: string, answer: string): string => `${promptId}\u0000${liveKey(answer)}`;

/** The rounds whose guess is off the list but could have been confirmed by a live check. */
export function liveLookups(prompts: readonly Prompt[], rounds: readonly SubmittedRound[]): { promptId: string; answerKey: string }[] {
  return rounds.flatMap((r, i) => {
    const prompt = prompts[i];
    if (!prompt || !liveCheckOf(prompt) || !r.answer.trim()) return [];
    if (r.entityName && prompt.entities.some((e) => e.name === r.entityName)) return [];
    if (matchLocal(prompt, r.answer)?.via === "exact") return [];
    return [{ promptId: prompt.id, answerKey: liveKey(r.answer) }];
  });
}

/** Scores a climb against its day's prompts (from dayPrompts(), src/lib/content/server.ts), in order. */
export function scoreRounds(prompts: readonly Prompt[], rounds: readonly SubmittedRound[], approved: ReadonlyMap<string, LiveApproval> = new Map()): ScoredRun {
  const answers = rounds.map((r, i): ScoredAnswer => {
    const prompt = prompts[i];
    const picked = r.entityName ? prompt.entities.find((e) => e.name === r.entityName) : undefined;
    // A typed answer scores only on an exact bank match: a typo match is a "Did you mean?", and the round
    // carries entityName when the player accepted it.
    const exact = r.answer.trim() ? matchLocal(prompt, r.answer) : null;
    const approval = !picked && exact?.via !== "exact" && r.answer.trim() ? approved.get(liveApprovalKey(prompt.id, r.answer)) : undefined;
    const viaLive = approval?.entityName ? prompt.entities.find((e) => e.name === approval.entityName) : undefined;
    const entity = picked ?? (exact?.via === "exact" ? exact.entity : viaLive);
    // A live check confirmed an answer the list doesn't have: it scores as a deep cut. Only the player's words are kept.
    const check = liveCheckOf(prompt);
    if (!entity && approval && check) return { promptId: prompt.id, typed: r.answer, matched: r.answer.trim(), pts: livePts(check), via: "live" };
    return entity
      ? { promptId: prompt.id, typed: r.answer, matched: entity.name, pts: entity.pts, via: "bank" }
      : { promptId: prompt.id, typed: r.answer, matched: null, pts: 0, via: "none" };
  });
  const tiers = answers.map((a) => a.pts);
  const score = tiers.reduce((sum, p) => sum + p, 0);
  return { answers, tiers, score, feet: feetFor(score) };
}

export function cleanName(raw: string): string {
  const name = raw
    .replace(/[\p{C}]/gu, "") // control and invisible characters
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  return name || DEFAULT_NAME;
}

/** Minutes since midnight in Pacific time. */
function pacificMinutes(d = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** The ranked day a daily climb counts for, or null. The server decides; the browser's clock is never trusted. */
export function acceptedDate(requested: string): string | null {
  const today = pacificDateKey();
  if (requested === today) return today;
  if (requested === addDays(today, -1) && pacificMinutes() < GRACE_MINUTES) return requested;
  return null;
}

/** Whether a replay of this date can be saved: any day from launch to today (any day at all in dev, for ?day=N). */
export function replayableDate(date: string, dev = process.env.NODE_ENV !== "production"): boolean {
  if (date < LAUNCH_DATE) return false;
  return dev || date <= pacificDateKey();
}
