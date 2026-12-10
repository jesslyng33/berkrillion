/**
 * Which prompts each daily puzzle asks. No randomness: the daily walks the prompt bank in its written
 * order, ROUNDS_PER_DAY prompts a day.
 *
 *   1. A day already recorded in prompts/days.json shows exactly what it showed then.
 *   2. Each later day takes the next prompts from the upcoming queue, in order.
 *   3. If the queue runs dry, the rest of the day is filled by replaying the whole bank in order.
 *
 * Archiving (moving a day's prompts to used/ and recording it in days.json) never changes any day:
 * it only turns rule 2 into rule 1 for days that have arrived.
 */
import { BERKELEY_PROMPTS, PLAYED_DAYS, PROMPTS_BY_ID, QUEUE_PROMPTS } from "@/data/bank";
import type { PlayedDay, Prompt } from "@/data/schema";
import { LAUNCH_DATE, ROUNDS_PER_DAY, addDays, dayNumber, daysBetween } from "./calendar";

export interface ScheduleInput {
  /** Days already gone out, contiguous from LAUNCH_DATE. */
  played: readonly PlayedDay[];
  /** Fresh prompt ids not yet asked, in asking order. */
  queue: readonly string[];
  /** Every playable prompt id in canonical order, for when the queue runs dry. */
  replay: readonly string[];
}

/** The prompt ids for one date. Pure: same input, same answer. */
export function planDay(date: string, input: ScheduleInput, perDay: number = ROUNDS_PER_DAY): string[] {
  if (date < LAUNCH_DATE) return [];
  const pinned = input.played.find((d) => d.date === date);
  if (pinned) return [...pinned.ids];

  const lastPlayed = input.played.at(-1)?.date ?? addDays(LAUNCH_DATE, -1);
  const offset = daysBetween(lastPlayed, date) - 1;
  if (offset < 0) return [];

  const fresh = input.queue.slice(offset * perDay, offset * perDay + perDay);
  return [...fresh, ...replayFill(date, fresh, input.replay, perDay - fresh.length)];
}

/** Fills a short day from the full bank, starting at a point fixed by the day number. */
function replayFill(date: string, taken: readonly string[], replay: readonly string[], needed: number): string[] {
  const out: string[] = [];
  if (needed <= 0 || replay.length === 0) return out;
  const start = ((dayNumber(date) - 1) * ROUNDS_PER_DAY) % replay.length;
  for (let k = 0; k < replay.length && out.length < needed; k++) {
    const id = replay[(start + k) % replay.length];
    if (!taken.includes(id)) out.push(id);
  }
  return out;
}

/** The schedule input built from the prompt bank on disk. */
export function bankSchedule(): ScheduleInput {
  return {
    played: PLAYED_DAYS,
    queue: QUEUE_PROMPTS.map((p) => p.id),
    replay: BERKELEY_PROMPTS.map((p) => p.id),
  };
}

/** The canonical prompts for a date: identical for every player, in fixed order. */
export function promptsForDate(date: string): Prompt[] {
  return planDay(date, bankSchedule()).map((id) => {
    const p = PROMPTS_BY_ID.get(id);
    if (!p) throw new Error(`Daily ${date} names unknown prompt "${id}"`);
    return p;
  });
}
