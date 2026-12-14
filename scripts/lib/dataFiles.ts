/** Reading and writing src/data files in the hand-written one-item-per-line style. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUCKETS as CONTENT_BUCKETS, CONTENT_CATEGORIES, type ContentFiles } from "../../src/lib/content/types";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DATA = path.join(ROOT, "src/data");
export const CATEGORIES = ["academic", "bayarea", "clubs", "food", "greek", "location", "people"] as const;
export const BUCKETS = ["upcoming", "used"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Bucket = (typeof BUCKETS)[number];
export type AnswerFile = Record<string, Record<string, unknown>[]>;

export const answerPath = (bucket: Bucket, category: Category): string => path.join(DATA, "answers", bucket, `${category}.json`);

export const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(DATA, rel), "utf8")) as T;

/** One item per line. */
export const formatList = (items: readonly unknown[]): string =>
  items.length ? `[\n${items.map((x) => `  ${JSON.stringify(x)}`).join(",\n")}\n]\n` : "[]\n";

/** One answer per line, grouped under its prompt id. */
export function formatAnswerFile(obj: AnswerFile): string {
  const entries = Object.entries(obj);
  if (!entries.length) return "{}\n";
  const body = entries.map(([id, arr]) =>
    arr.length ? `  ${JSON.stringify(id)}: [\n${arr.map((a) => `    ${JSON.stringify(a)}`).join(",\n")}\n  ]` : `  ${JSON.stringify(id)}: []`,
  );
  return `{\n${body.join(",\n")}\n}\n`;
}

export interface LoadedAnswerFile {
  bucket: Bucket;
  category: Category;
  data: AnswerFile;
  mtimeMs: number;
}

export function loadAnswerFile(bucket: Bucket, category: Category): LoadedAnswerFile {
  const file = answerPath(bucket, category);
  return { bucket, category, data: JSON.parse(fs.readFileSync(file, "utf8")) as AnswerFile, mtimeMs: fs.statSync(file).mtimeMs };
}

/** Writes an answer file, refusing if someone else changed it since it was loaded. */
export function saveAnswerFile(loaded: LoadedAnswerFile, data: AnswerFile): void {
  const file = answerPath(loaded.bucket, loaded.category);
  if (fs.statSync(file).mtimeMs !== loaded.mtimeMs) {
    throw new Error(`${path.relative(ROOT, file)} changed on disk while this ran (another process is writing it). Nothing was written to it; run again.`);
  }
  // Temp file + rename, so a reader never sees a half-written file.
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, formatAnswerFile(data));
  fs.renameSync(tmp, file);
}

/** Writes the whole bank (as rebuilt by `npm run content:pull`) in this same style. Temp file + rename per file. */
export function writeContentFiles(files: ContentFiles, dir = DATA): void {
  const write = (rel: string, text: string) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  };
  write("prompts/upcoming.json", formatList(files.upcoming as unknown[]));
  write("prompts/used.json", formatList(files.used as unknown[]));
  write("prompts/days.json", formatList(files.days as unknown[]));
  for (const bucket of CONTENT_BUCKETS) {
    for (const category of CONTENT_CATEGORIES) write(`answers/${bucket}/${category}.json`, formatAnswerFile(files.answers[bucket][category] as AnswerFile));
  }
}
