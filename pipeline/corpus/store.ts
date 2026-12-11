/** Corpus storage: one JSONL file per source under pipeline/.cache/corpus/, lines of {id, date, text}. */
import fs from "node:fs";
import path from "node:path";
import { CACHE_ROOT } from "../http";

export const CORPUS_DIR = path.join(CACHE_ROOT, "corpus");

export interface Doc {
  id: string;
  date: string;
  /** Normalized tokens joined by spaces (same normalizer the game uses). */
  text: string;
}

const fileFor = (source: string) => path.join(CORPUS_DIR, `${source}.jsonl`);

export function knownIds(source: string): Set<string> {
  const file = fileFor(source);
  if (!fs.existsSync(file)) return new Set();
  return new Set(
    fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => (JSON.parse(l) as Doc).id),
  );
}

export function appendDocs(source: string, docs: Doc[]): void {
  if (!docs.length) return;
  fs.mkdirSync(CORPUS_DIR, { recursive: true });
  fs.appendFileSync(fileFor(source), docs.map((d) => JSON.stringify(d)).join("\n") + "\n");
}

/** All corpus documents' normalized text, across sources. */
export function loadCorpus(): string[] {
  if (!fs.existsSync(CORPUS_DIR)) return [];
  return fs
    .readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith(".jsonl"))
    .flatMap((f) =>
      fs
        .readFileSync(path.join(CORPUS_DIR, f), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as Doc).text),
    );
}

export function corpusStats(): Record<string, number> {
  if (!fs.existsSync(CORPUS_DIR)) return {};
  return Object.fromEntries(
    fs
      .readdirSync(CORPUS_DIR)
      .filter((f) => f.endsWith(".jsonl"))
      .map((f) => [f.replace(/\.jsonl$/, ""), fs.readFileSync(path.join(CORPUS_DIR, f), "utf8").split("\n").filter(Boolean).length]),
  );
}
