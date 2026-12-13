import type { PublicPrompt, Verdict } from "@/lib/game/verdict";

/**
 * The browser's side of the prompt bank: questions from /api/day, guesses judged by /api/judge.
 * No answer list ever reaches the browser.
 */

const DAY_TIMEOUT_MS = 10_000;
const JUDGE_TIMEOUT_MS = 9_000;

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
  return r.kind === "match" && typeof r.name === "string" && typeof r.pts === "number" && typeof r.note === "string" && (r.via === "bank" || r.via === "live");
}

/** Judges one guess on the server. Null when it couldn't be checked (offline, timeout, server error). */
export async function judgeGuessRemote(date: string, promptId: string, answer: string): Promise<Verdict | null> {
  try {
    const res = await fetch("/api/judge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, promptId, answer }),
      signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isVerdict(body) ? body : null;
  } catch {
    return null;
  }
}
