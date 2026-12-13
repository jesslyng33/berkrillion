/**
 * The prompt bank as Supabase rows (supabase/migrations/005_content.sql), and back.
 *
 *   content_prompts  one question per row, no answers: what the daily schedule needs
 *   content_answers  one prompt's answer list per row: the server loads only the day being played
 *   content_days     prompts/days.json, one day per row
 *
 * Each row keeps the item exactly as written (`raw`) plus its place in its file (`position`), so the files can be
 * rebuilt byte for byte (`npm run content:pull`). `hash` lets a push upload only what changed.
 */
import { createHash } from "node:crypto";
import { BUCKETS, CONTENT_CATEGORIES, type AnswerFileData, type Bucket, type ContentCategory, type ContentFiles } from "./types";

export interface PromptRow {
  id: string;
  bucket: Bucket;
  position: number;
  category: string;
  /** How many answers it has: 0 means the daily skips it. */
  answer_count: number;
  raw: unknown;
  hash: string;
}

export interface AnswerRow {
  prompt_id: string;
  bucket: Bucket;
  category: ContentCategory;
  position: number;
  answers: unknown;
  hash: string;
}

export interface DayRow {
  date: string;
  position: number;
  raw: unknown;
  hash: string;
}

export interface ContentRows {
  prompts: PromptRow[];
  answers: AnswerRow[];
  days: DayRow[];
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const hashOf = (...parts: unknown[]): string => sha256(JSON.stringify(parts));

const listOf = (v: unknown, file: string): unknown[] => {
  if (!Array.isArray(v)) throw new Error(`${file} must be an array`);
  return v;
};

function idOf(raw: unknown, file: string, i: number): string {
  const id = (raw as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id) throw new Error(`${file} [${i}] has no "id"`);
  return id;
}

function dateOf(raw: unknown, i: number): string {
  const date = (raw as { date?: unknown } | null)?.date;
  if (typeof date !== "string" || !date) throw new Error(`prompts/days.json [${i}] has no "date"`);
  return date;
}

/** Splits the files into rows. */
export function filesToRows(files: ContentFiles): ContentRows {
  const answerCount = (bucket: Bucket, category: string, id: string): number => {
    const list = (files.answers[bucket] as Record<string, AnswerFileData | undefined>)[category]?.[id];
    return Array.isArray(list) ? list.length : 0;
  };
  const prompts = BUCKETS.flatMap((bucket) =>
    listOf(files[bucket], `prompts/${bucket}.json`).map((raw, position): PromptRow => {
      const id = idOf(raw, `prompts/${bucket}.json`, position);
      const category = String((raw as { category?: unknown }).category ?? "");
      const answer_count = answerCount(bucket, category, id);
      return { id, bucket, position, category, answer_count, raw, hash: hashOf(bucket, position, answer_count, raw) };
    }),
  );
  const answers = BUCKETS.flatMap((bucket) =>
    CONTENT_CATEGORIES.flatMap((category) =>
      Object.entries(files.answers[bucket][category] ?? {}).map(
        ([prompt_id, list], position): AnswerRow => ({ prompt_id, bucket, category, position, answers: list, hash: hashOf(bucket, category, position, list) }),
      ),
    ),
  );
  const days = listOf(files.days, "prompts/days.json").map((raw, position): DayRow => ({ date: dateOf(raw, position), position, raw, hash: hashOf(position, raw) }));
  return { prompts, answers, days };
}

const byPosition = <T extends { position: number }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => a.position - b.position);

/** Rebuilds the files from rows. */
export function rowsToFiles(rows: ContentRows): ContentFiles {
  const questions = (bucket: Bucket) => byPosition(rows.prompts.filter((r) => r.bucket === bucket)).map((r) => r.raw);
  const answerFile = (bucket: Bucket, category: ContentCategory): AnswerFileData =>
    Object.fromEntries(byPosition(rows.answers.filter((r) => r.bucket === bucket && r.category === category)).map((r) => [r.prompt_id, r.answers]));
  const answersFor = (bucket: Bucket) =>
    Object.fromEntries(CONTENT_CATEGORIES.map((c) => [c, answerFile(bucket, c)])) as Record<ContentCategory, AnswerFileData>;
  return {
    upcoming: questions("upcoming"),
    used: questions("used"),
    days: byPosition(rows.days).map((r) => r.raw),
    answers: { upcoming: answersFor("upcoming"), used: answersFor("used") },
  };
}

/** One hash for the whole bank: changes whenever any row does. */
export function contentHash(rows: ContentRows): string {
  const keys = [
    ...rows.prompts.map((r) => `p:${r.id}:${r.hash}`),
    ...rows.answers.map((r) => `a:${r.prompt_id}:${r.hash}`),
    ...rows.days.map((r) => `d:${r.date}:${r.hash}`),
  ].sort();
  return sha256(keys.join("\n"));
}
