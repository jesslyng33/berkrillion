/**
 * Which prompts each daily puzzle asks. No randomness: one prompt from each category, always in
 * DAILY_CATEGORY_ORDER, and within a category the prompts go in their written order.
 *
 *   Day 1: 1st academic, 1st club, 1st person, 1st greek, 1st food, 1st location, 1st Bay Area
 *   Day 2: 2nd of each, and so on.
 *
 *   1. A day already recorded in prompts/days.json shows exactly what it showed then.
 *   2. Each later day takes the next upcoming prompt from every category.
 *   3. A category that runs out of upcoming prompts starts over from its own first prompt.
 *
 * Archiving (moving a day's prompts to used/ and recording it in days.json) never changes any day:
 * it only turns rule 2 into rule 1 for days that have arrived.
 */
import { BERKELEY_PROMPTS, PLAYED_DAYS, PROMPTS_BY_ID, QUEUE_PROMPTS } from "@/data/bank";
import type { CategoryId, PlayedDay, Prompt } from "@/data/schema";
import { LAUNCH_DATE, addDays, dayNumber, daysBetween } from "./calendar";

/** The order categories appear in within every daily, one prompt each. */
export const DAILY_CATEGORY_ORDER: readonly CategoryId[] = ["academic", "clubs", "people", "greek", "food", "location", "bayarea"];

type ByCategory = Readonly<Partial<Record<CategoryId, readonly string[]>>>;

export interface ScheduleInput {
  /** Days already gone out, contiguous from LAUNCH_DATE. */
  played: readonly PlayedDay[];
  /** Per category: playable prompt ids not yet asked, in asking order. */
  queues: ByCategory;
  /** Per category: every playable prompt id in canonical order (used, then upcoming), for start-overs. */
  replays: ByCategory;
}

interface PromptRef {
  id: string;
  category: CategoryId;
}

const group = (refs: readonly PromptRef[]): ByCategory =>
  refs.reduce<Partial<Record<CategoryId, string[]>>>((acc, r) => ({ ...acc, [r.category]: [...(acc[r.category] ?? []), r.id] }), {});

/** Builds the schedule input from playable prompts: used (in play order) and upcoming (in asking order). */
export function scheduleInputFrom(played: readonly PlayedDay[], usedPlayable: readonly PromptRef[], queue: readonly PromptRef[]): ScheduleInput {
  return { played, queues: group(queue), replays: group([...usedPlayable, ...queue]) };
}

/** The prompt ids for one date. Pure: same input, same answer. */
export function planDay(date: string, input: ScheduleInput, order: readonly CategoryId[] = DAILY_CATEGORY_ORDER): string[] {
  if (date < LAUNCH_DATE) return [];
  const pinned = input.played.find((d) => d.date === date);
  if (pinned) return [...pinned.ids];

  const lastPlayed = input.played.at(-1)?.date ?? addDays(LAUNCH_DATE, -1);
  const offset = daysBetween(lastPlayed, date) - 1;
  if (offset < 0) return [];

  return order.flatMap((category) => {
    const queue = input.queues[category] ?? [];
    if (offset < queue.length) return [queue[offset]];
    const replay = input.replays[category] ?? [];
    return replay.length ? [replay[(dayNumber(date) - 1) % replay.length]] : [];
  });
}

/** The schedule input built from the prompt bank on disk. */
export function bankSchedule(): ScheduleInput {
  const queued = new Set(QUEUE_PROMPTS.map((p) => p.id));
  return scheduleInputFrom(PLAYED_DAYS, BERKELEY_PROMPTS.filter((p) => !queued.has(p.id)), QUEUE_PROMPTS);
}

/** The canonical prompts for a date: identical for every player, in fixed order. */
export function promptsForDate(date: string): Prompt[] {
  return planDay(date, bankSchedule()).map((id) => {
    const p = PROMPTS_BY_ID.get(id);
    if (!p) throw new Error(`Daily ${date} names unknown prompt "${id}"`);
    return p;
  });
}
