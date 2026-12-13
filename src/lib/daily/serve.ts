/**
 * Server only: what the browser may know about a day's puzzle. The answer lists stay on the server; the browser gets
 * the prompt text (servedPrompt), asks /api/guess about each guess, and gets a round's reveal (/api/reveal) after.
 * Days after today are never served, so nobody can read ahead (dev builds can, for ?day=N previews).
 */
import type { Prompt, Question } from "@/data/schema";
import { LAUNCH_DATE, pacificDateKey } from "./calendar";
import { promptsForDate } from "./schedule";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The day's prompts, with answers, if that day can be played now; null for a bad date or a day still to come. */
export function playablePrompts(date: string): Prompt[] | null {
  if (!DATE_RE.test(date) || date < LAUNCH_DATE) return null;
  if (process.env.NODE_ENV === "production" && date > pacificDateKey()) return null;
  const prompts = promptsForDate(date);
  return prompts.length ? prompts : null;
}

/** One prompt of a playable day, or null. */
export function playablePrompt(date: string, promptId: string): Prompt | null {
  return playablePrompts(date)?.find((p) => p.id === promptId) ?? null;
}

/** A prompt as the browser sees it: everything but its answers. */
export function servedPrompt(p: Prompt): Question {
  const { id, category, pack, text, live } = p;
  return live === undefined ? { id, category, pack, text } : { id, category, pack, text, live };
}
