/**
 * Which prompts each daily puzzle asks: one prompt from each category, and within a category the prompts go in
 * their written order. Days before SHUFFLE_FROM ask the categories in DAILY_CATEGORY_ORDER; every day from then on
 * asks them in its own order, shuffled with the date as the seed, so it is the same for every player and server but
 * changes daily.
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
import type { Bank } from "@/data/bank";
import type { CategoryId, PlayedDay, Prompt } from "@/data/schema";
import { hashString, mulberry32, shuffle } from "@/lib/random";
import { LAUNCH_DATE, addDays, dayNumber, daysBetween } from "./calendar";

/** The fixed category order (one prompt each), used until SHUFFLE_FROM. Later days shuffle it: see categoryOrderFor. */
export const DAILY_CATEGORY_ORDER: readonly CategoryId[] = ["academic", "clubs", "people", "greek", "food", "location", "bayarea"];

/**
 * The first date whose category order is shuffled. Days before it already went out in the fixed order, so they keep
 * it (changing a day that has been played would change it for everyone who already played).
 */
export const SHUFFLE_FROM = "2026-12-14";

/**
 * Owner-chosen orders for specific dates, used instead of the shuffle. Pin a date only before it goes out: changing
 * a played day's order changes it for everyone who already played. Each must list every category once.
 */
export const PINNED_CATEGORY_ORDERS: Readonly<Record<string, readonly CategoryId[]>> = {
  "2026-12-14": ["bayarea", "academic", "greek", "people", "location", "food", "clubs"],
  // The housing prompt opens the day; the rest keep the order the shuffle gave this date.
  "2026-12-15": ["location", "academic", "clubs", "people", "bayarea", "food", "greek"],
  // The content-creator prompt (in the Bay Area slot) goes second; the rest keep the order the shuffle gave this date.
  "2026-12-16": ["food", "bayarea", "academic", "clubs", "location", "greek", "people"],
  // The dining hall food prompt goes third and the Cal Olympian prompt last; the rest keep the shuffle's order.
  "2026-12-17": ["academic", "location", "food", "greek", "bayarea", "clubs", "people"],
};

/** The category order for a date: DAILY_CATEGORY_ORDER before SHUFFLE_FROM, a pinned order, else shuffled by date. */
export function categoryOrderFor(date: string): readonly CategoryId[] {
  if (date < SHUFFLE_FROM || date <= LAUNCH_DATE) return DAILY_CATEGORY_ORDER;
  const pinned = PINNED_CATEGORY_ORDERS[date];
  if (pinned) return pinned;
  return shuffle(DAILY_CATEGORY_ORDER, mulberry32(hashString(`category-order:${date}`)));
}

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
export function planDay(date: string, input: ScheduleInput, order: readonly CategoryId[] = categoryOrderFor(date)): string[] {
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

/** The schedule input for a bank. */
export function bankSchedule(bank: Pick<Bank, "playedDays" | "playablePrompts" | "queuePrompts">): ScheduleInput {
  const queued = new Set(bank.queuePrompts.map((p) => p.id));
  return scheduleInputFrom(bank.playedDays, bank.playablePrompts.filter((p) => !queued.has(p.id)), bank.queuePrompts);
}

/** The canonical prompts for a date: identical for every player, in that date's category order. */
export function promptsForDate(bank: Bank, date: string): Prompt[] {
  return planDay(date, bankSchedule(bank)).map((id) => {
    const p = bank.promptsById.get(id);
    if (!p) throw new Error(`Daily ${date} names unknown prompt "${id}"`);
    return p;
  });
}
