import type { PublicPrompt, Verdict } from "@/lib/game/verdict";
import { playerId } from "@/lib/leaderboard/client";

/**
 * The browser's side of the prompt bank: questions from /api/day, guesses judged by /api/judge.
 * No answer list ever reaches the browser.
 */

const DAY_TIMEOUT_MS = 10_000;
/** A guess gets two tries (see judgeGuessRemote): the clock is paused for both, so together they stay well under 10s. */
const JUDGE_TIMEOUT_MS = 5_000;
const JUDGE_RETRY_TIMEOUT_MS = 4_000;
const JUDGE_RETRY_AFTER_MS = 300;

/** In-flight and finished day fetches, so a prefetch and the Start tap share one request. */
const days = new Map<string, Promise<PublicPrompt[]>>();

function isPublicPrompt(v: unknown): v is PublicPrompt {
  const p = v as Record<string, unknown> | null;
  return !!p && typeof p.id === "string" && typeof p.category === "string" && typeof p.pack === "string" && typeof p.text === "string";
}

async function fetchDay(date: string): Promise<PublicPrompt[]> {
  const res = await fetch(`/api/day/${date}`, { signal: AbortSignal.timeout(DAY_TIMEOUT_MS) });
  if (!res.ok) throw new Error(res.status === 404 ? "There's no puzzle for that day." : "Couldn't load the puzzle. Check your connection and try again.");
  const body = (await res.json()) as { prompts?: unknown };
  if (!Array.isArray(body.prompts) || !body.prompts.every(isPublicPrompt) || !body.prompts.length) throw new Error("Couldn't load the puzzle.");
  return body.prompts;
}

/** A day's questions. Cached for the page's lifetime; a failure isn't cached, so trying again refetches. */
export function loadDay(date: string): Promise<PublicPrompt[]> {
  const hit = days.get(date);
  if (hit) return hit;
  const p = fetchDay(date);
  days.set(date, p);
  p.catch(() => days.delete(date));
  return p;
}

function isVerdict(v: unknown): v is Verdict {
  const r = v as Record<string, unknown> | null;
  if (!r || typeof r.kind !== "string") return false;
  if (r.kind === "miss") return true;
  if (r.kind === "suggest") return typeof r.name === "string";
  const othersOk = r.others === undefined || r.others === null || (typeof r.others === "number" && Number.isInteger(r.others) && r.others >= 0);
  return (
    r.kind === "match" &&
    typeof r.name === "string" &&
    typeof r.pts === "number" &&
    typeof r.note === "string" &&
    (r.via === "bank" || r.via === "live") &&
    othersOk
  );
}

/** The browser id for the same-answer count; undefined if storage is blocked, so judging never breaks over it. */
function safePlayerId(): string | undefined {
  try {
    return playerId();
  } catch {
    return undefined;
  }
}

/** One try: the verdict, "retry" for a failure worth trying again (no connection, timeout, server error), or null. */
async function judgeOnce(date: string, promptId: string, answer: string, timeoutMs: number): Promise<Verdict | "retry" | null> {
  try {
    const res = await fetch("/api/judge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, promptId, answer, playerId: safePlayerId() }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // 5xx: the server or Supabase hiccuped. 4xx (bad request, wrong day, rate limited) won't change on a retry.
    if (!res.ok) return res.status >= 500 ? "retry" : null;
    const body: unknown = await res.json();
    return isVerdict(body) ? body : null;
  } catch {
    return "retry"; // offline, dropped connection or timeout: campus wifi and phone data blips
  }
}

/**
 * Judges one guess on the server, trying once more after a network blip or server error. Null when it still couldn't
 * be checked: the game shows "couldn't check" and keeps the guess, never a miss.
 */
export async function judgeGuessRemote(date: string, promptId: string, answer: string): Promise<Verdict | null> {
  const first = await judgeOnce(date, promptId, answer, JUDGE_TIMEOUT_MS);
  if (first !== "retry") return first;
  await new Promise((done) => setTimeout(done, JUDGE_RETRY_AFTER_MS));
  const second = await judgeOnce(date, promptId, answer, JUDGE_RETRY_TIMEOUT_MS);
  return second === "retry" ? null : second;
}
