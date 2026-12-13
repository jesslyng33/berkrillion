import type { CategoryId } from "@/data/schema";

/**
 * The prompt bank's source files, parsed but not yet validated: the same shape whether they come from disk
 * (src/data/prompts, src/data/answers) or from Supabase (src/lib/content/rows.ts rebuilds them from rows).
 */
export const BUCKETS = ["upcoming", "used"] as const;
export type Bucket = (typeof BUCKETS)[number];

/** The categories that have answer files. */
export const CONTENT_CATEGORIES = ["academic", "bayarea", "clubs", "food", "greek", "location", "people"] as const satisfies readonly CategoryId[];
export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];

/** One answers/<bucket>/<category>.json file: prompt id → answer list, in written order. */
export type AnswerFileData = Record<string, unknown>;

export interface ContentFiles {
  /** prompts/upcoming.json, in asking order. */
  upcoming: unknown;
  /** prompts/used.json, in the order asked. */
  used: unknown;
  /** prompts/days.json. */
  days: unknown;
  answers: Record<Bucket, Record<ContentCategory, AnswerFileData>>;
}
