/**
 * Reads the prompt bank's source files from disk (src/data/prompts, src/data/answers). For scripts, tests and dev.
 * These folders are gitignored: `npm run content:pull` fills them from Supabase.
 *
 * Uses node:fs, so a browser component that imports this fails the build: answers can't leak into the page by accident.
 */
import fs from "node:fs";
import path from "node:path";
import { BUCKETS, CONTENT_CATEGORIES, type AnswerFileData, type Bucket, type ContentCategory, type ContentFiles } from "./types";

/** The repo root. process.cwd() is the root for Next, vitest and the npm scripts alike. */
export const CONTENT_ROOT = process.env.CONTENT_ROOT ?? process.cwd();
const dataDir = (root: string) => path.join(root, "src/data");

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, "utf8"));

/** The files that make up the bank, relative to src/data. */
export function contentPaths(): string[] {
  const answers = BUCKETS.flatMap((b) => CONTENT_CATEGORIES.map((c) => answerFilePath(b, c)));
  return ["prompts/upcoming.json", "prompts/used.json", "prompts/days.json", ...answers];
}

export const answerFilePath = (bucket: Bucket, category: ContentCategory): string => `answers/${bucket}/${category}.json`;

/** True when this checkout has the bank's files (a fresh clone doesn't until `npm run content:pull`). */
export function hasLocalContent(root = CONTENT_ROOT): boolean {
  return contentPaths().every((rel) => fs.existsSync(path.join(dataDir(root), rel)));
}

/** Reads every source file. Throws with a hint when they're missing. */
export function readLocalFiles(root = CONTENT_ROOT): ContentFiles {
  if (!hasLocalContent(root)) {
    throw new Error("The prompt and answer files aren't on this machine (src/data/prompts, src/data/answers). Run `npm run content:pull`.");
  }
  const dir = dataDir(root);
  const answersFor = (bucket: Bucket) =>
    Object.fromEntries(CONTENT_CATEGORIES.map((c) => [c, readJson(path.join(dir, answerFilePath(bucket, c))) as AnswerFileData])) as Record<
      ContentCategory,
      AnswerFileData
    >;
  return {
    upcoming: readJson(path.join(dir, "prompts/upcoming.json")),
    used: readJson(path.join(dir, "prompts/used.json")),
    days: readJson(path.join(dir, "prompts/days.json")),
    answers: { upcoming: answersFor("upcoming"), used: answersFor("used") },
  };
}

/** Newest modification time across the files, so a cache can tell when they changed. */
export function localContentVersion(root = CONTENT_ROOT): number {
  const dir = dataDir(root);
  return Math.max(...contentPaths().map((rel) => fs.statSync(path.join(dir, rel)).mtimeMs));
}
