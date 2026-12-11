/**
 * The only place the pipeline reads or writes the game's answer files. Rules (the app and the daily
 * archiver edit these files too, so the pipeline must never work from a stale copy):
 * - It only ever writes src/data/answers/upcoming/<category>.json. Answers in answers/used/ are history.
 * - A prompt listed in src/data/prompts/used.json is never written, anywhere.
 * - The file is re-read immediately before each write, only that one prompt's entry is replaced, and a
 *   prompt that left upcoming/ in the meantime (archived) is skipped, not re-added.
 * - Writes are atomic (temp file + rename), so the app never reads a half-written file.
 * - Pipeline processes running at the same time take a lock per file, so none loses another's update.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoredAnswer } from "./types";

export type WriteResult = "written" | "skipped-used" | "skipped-missing" | "skipped-changed";

const upcomingPath = (root: string, category: string) => path.join(root, "src/data/answers/upcoming", `${category}.json`);

function usedPromptIds(root: string): Set<string> {
  const file = path.join(root, "src/data/prompts/used.json");
  if (!fs.existsSync(file)) return new Set();
  const list = JSON.parse(fs.readFileSync(file, "utf8")) as { id: string }[];
  return new Set(list.map((q) => q.id));
}

function readFile(file: string): Record<string, StoredAnswer[]> {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, StoredAnswer[]>) : {};
}

/** The prompt's current answers in upcoming/, or null when it's used or not in upcoming/. */
export function readUpcoming(root: string, category: string, promptId: string): StoredAnswer[] | null {
  if (usedPromptIds(root).has(promptId)) return null;
  const data = readFile(upcomingPath(root, category));
  return Object.hasOwn(data, promptId) ? data[promptId] : null;
}

/** Same layout as the hand-edited files: one answer per line. */
function serialize(data: Record<string, StoredAnswer[]>): string {
  const body = Object.entries(data)
    .map(([id, list]) => (list.length ? `  ${JSON.stringify(id)}: [\n${list.map((a) => "    " + JSON.stringify(a)).join(",\n")}\n  ]` : `  ${JSON.stringify(id)}: []`))
    .join(",\n");
  return `{\n${body}\n}\n`;
}

const LOCK_DIR = path.join(os.tmpdir(), "krillion-pipeline-locks");
const LOCK_STALE_MS = 30_000;
const LOCK_TIMEOUT_MS = 60_000;
const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Cross-process lock: mkdir is atomic. Kept outside the repo so the app never sees it. */
function withFileLock<T>(file: string, fn: () => T): T {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const lock = path.join(LOCK_DIR, createHash("sha1").update(path.resolve(file)).digest("hex"));
  const started = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) {
        // Take the stale lock over by renaming it to a name only this process knows, then delete that. Two
        // waiters can't both remove a fresh lock: the loser's rename fails and it simply tries mkdir again.
        const doomed = `${lock}.stale.${process.pid}.${Date.now()}`;
        try {
          fs.renameSync(lock, doomed);
          fs.rmSync(doomed, { recursive: true, force: true });
        } catch {
          /* someone else took it over first */
        }
      }
      else if (Date.now() - started > LOCK_TIMEOUT_MS) throw new Error(`Timed out waiting for the lock on ${file}`);
      else sleepSync(20 + Math.random() * 30);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

/**
 * Replace one prompt's answers in upcoming/, reading the file fresh right now (under a lock).
 * Pass `expected` (the list the new answers were derived from): if the prompt changed since, nothing is written and
 * the result is "skipped-changed", so a slow build can't overwrite edits made meanwhile (aliases, hand fixes).
 */
export function writePromptAnswers(root: string, category: string, promptId: string, answers: StoredAnswer[], expected?: StoredAnswer[]): WriteResult {
  if (usedPromptIds(root).has(promptId)) return "skipped-used";
  const file = upcomingPath(root, category);
  return withFileLock(file, () => {
    const fresh = readFile(file);
    if (!Object.hasOwn(fresh, promptId)) return "skipped-missing";
    if (expected && JSON.stringify(fresh[promptId]) !== JSON.stringify(expected)) return "skipped-changed";
    const next = Object.fromEntries(Object.entries(fresh).map(([id, list]) => [id, id === promptId ? answers : list]));
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, serialize(next));
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return "written";
  });
}
