/**
 * Loading one day's prompts without loading the whole bank.
 *
 * The schedule needs only the questions and which of them have answers (the skeleton). Once it has picked the day's
 * prompt ids, only those prompts' answers are fetched. So the server's memory and each query stay the same size
 * however big the bank grows.
 */
import { entitiesFrom, readPlayedDays, readQuestions, toPrompt, type Questions } from "@/data/bank";
import type { PlayedDay, Prompt, Question } from "@/data/schema";
import { planDay, scheduleInputFrom, type ScheduleInput } from "@/lib/daily/schedule";
import type { AnswerRow, ContentRows, DayRow, PromptRow } from "./rows";
import { rowsToFiles } from "./rows";
import type { ContentFiles } from "./types";

export interface Skeleton {
  questions: Questions;
  playedDays: PlayedDay[];
  /** Ids of the prompts that have at least one answer. */
  answered: ReadonlySet<string>;
}

export type AnswerLookup = ReadonlyMap<string, Pick<AnswerRow, "bucket" | "category" | "answers">>;

/** Where the bank's rows come from: Supabase in production, the local files in dev and tests. */
export interface ContentStore {
  skeleton(): Promise<Skeleton>;
  /** The answer rows for these prompt ids (ids with no answers are simply missing). */
  answers(ids: readonly string[]): Promise<AnswerLookup>;
  /** Every file, rebuilt. Only for owner tools (the admin page): this one does load everything. */
  files(): Promise<ContentFiles>;
}

const byPosition = <T extends { position: number }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => a.position - b.position);

/** Builds the skeleton from question and day rows (no answers needed). */
export function skeletonFromRows(prompts: readonly Pick<PromptRow, "bucket" | "position" | "raw" | "answer_count" | "id">[], days: readonly Pick<DayRow, "position" | "raw">[]): Skeleton {
  const raws = (bucket: PromptRow["bucket"]) => byPosition(prompts.filter((r) => r.bucket === bucket)).map((r) => r.raw);
  const questions = readQuestions(raws("upcoming"), raws("used"));
  const ids = new Set([...questions.used, ...questions.upcoming].map((q) => q.id));
  return {
    questions,
    playedDays: readPlayedDays(byPosition(days).map((d) => d.raw), ids),
    answered: new Set(prompts.filter((r) => r.answer_count > 0).map((r) => r.id)),
  };
}

/** The same schedule input bankSchedule() builds from a full bank, from the skeleton alone. */
export function scheduleFromSkeleton(s: Skeleton): ScheduleInput {
  const answered = (q: Question) => s.answered.has(q.id);
  return scheduleInputFrom(s.playedDays, s.questions.used.filter(answered), s.questions.upcoming.filter(answered));
}

/** The prompt ids a date asks, in order. */
export const dayIds = (s: Skeleton, date: string): string[] => planDay(date, scheduleFromSkeleton(s));

/** A date's full prompts (with answers), loading only that day's answer rows. */
export async function loadDay(store: ContentStore, date: string): Promise<Prompt[]> {
  const skeleton = await store.skeleton();
  const ids = dayIds(skeleton, date);
  if (!ids.length) return [];
  const answers = await store.answers(ids);
  const byId = new Map([...skeleton.questions.used, ...skeleton.questions.upcoming].map((q) => [q.id, q]));
  return ids.map((id) => {
    const q = byId.get(id);
    if (!q) throw new Error(`Daily ${date} names unknown prompt "${id}"`);
    const row = answers.get(id);
    return toPrompt(q, entitiesFrom(row?.answers, `answers/${row?.bucket}/${row?.category}.json → "${id}"`));
  });
}

/** A store over rows already in memory: the local files in dev, and tests. */
export function rowsStore(rows: ContentRows): ContentStore {
  const skeleton = skeletonFromRows(rows.prompts, rows.days);
  const answers = new Map(rows.answers.map((r) => [r.prompt_id, r]));
  return {
    skeleton: async () => skeleton,
    answers: async (ids) => new Map(ids.flatMap((id) => (answers.has(id) ? [[id, answers.get(id)!] as const] : []))),
    files: async () => rowsToFiles(rows),
  };
}
