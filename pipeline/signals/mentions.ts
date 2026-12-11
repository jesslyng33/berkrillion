/**
 * Student-salience signal: in how many Berkeley corpus documents (Daily Cal, Berkeleyside, r/berkeley)
 * a candidate's name or one of its aliases appears. Document frequency, so one article repeating a name
 * counts once. This is the "how often it turns up in what people read and write" signal.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { matchKeys, norm } from "../text";
import type { Candidate } from "../types";

const MAX_NGRAM = 6;
const SYSTEM_DICTIONARY = "/usr/share/dict/words";
const LOCAL_NAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), "local-names.json");

let defaultCommon: Set<string> | null = null;
/**
 * One-word phrases that mean something else on their own: common English words (lowercase entries of the
 * system word list, if present) plus Berkeley street/place names. These never count as a single word.
 */
export function commonWords(): Set<string> {
  if (defaultCommon) return defaultCommon;
  const words = new Set<string>();
  if (fs.existsSync(SYSTEM_DICTIONARY)) {
    for (const w of fs.readFileSync(SYSTEM_DICTIONARY, "utf8").split("\n")) if (w && w === w.toLowerCase()) words.add(w);
  } else {
    console.warn(`  ! ${SYSTEM_DICTIONARY} not found: one-word common-word filtering is limited to local names`);
  }
  for (const w of (JSON.parse(fs.readFileSync(LOCAL_NAMES, "utf8")) as { words: string[] }).words) words.add(w);
  defaultCommon = words;
  return words;
}
/** A candidate's own one-word name found in more than this share of documents is too generic (e.g. "tower"). */
const GENERIC_SHARE = 0.02;
/** One-word *aliases* are riskier ("delta", "aka"): they only count when rarer than this share of documents. */
const ALIAS_GENERIC_SHARE = 0.003;
/** One-word aliases shorter than this never count ("dg", "sop", "cs"): too many accidental matches. */
const MIN_ALIAS_LENGTH = 4;

export interface MentionResult {
  counts: number[];
  /** One-word phrases ignored as too common, for the report. */
  ignored: string[];
}

function phrasesOf(c: Candidate): string[] {
  return [...new Set([c.name, ...c.aliases].map(norm))].filter((p) => p && p.split(" ").length <= MAX_NGRAM);
}

/** For each doc, the set of phrases (from `wanted`) that occur in it. */
function* phrasesPerDoc(docs: string[], wanted: Set<string>): Generator<Set<string>> {
  for (const doc of docs) {
    const tokens = doc.split(" ");
    const seen = new Set<string>();
    for (let i = 0; i < tokens.length; i++) {
      let gram = "";
      for (let n = 1; n <= MAX_NGRAM && i + n <= tokens.length; n++) {
        gram = n === 1 ? tokens[i] : `${gram} ${tokens[i + n - 1]}`;
        if (wanted.has(gram)) seen.add(gram);
      }
    }
    yield seen;
  }
}

/**
 * Pure given `common`: count, per candidate, the documents mentioning any of its phrases. `docs` are normalized
 * token strings. A one-word phrase never counts if it's a common word or local street/place name (`common`).
 */
export function countMentions(cands: Candidate[], docs: string[], common: Set<string> = commonWords()): MentionResult {
  const all = new Set(cands.flatMap(phrasesOf));

  // Pass 1: how common is each phrase? Drop one-word phrases that appear everywhere.
  const df = new Map<string, number>();
  for (const seen of phrasesPerDoc(docs, all)) for (const p of seen) df.set(p, (df.get(p) ?? 0) + 1);
  const share = (p: string) => (df.get(p) ?? 0) / Math.max(1, docs.length);
  // A candidate's own name, and that name minus a generic trailing word ("moffitt" for Moffitt Library),
  // are specific: popular ≠ generic, so they only face the loose GENERIC_SHARE rule.
  const ownNames = new Set(cands.flatMap((c) => matchKeys(c.name)));
  const oneWordAliases = new Set(cands.flatMap((c) => phrasesOf(c).filter((p) => !p.includes(" ") && p !== norm(c.name))));
  const ignoredSet = new Set<string>();
  for (const p of oneWordAliases) {
    if (ownNames.has(p)) continue; // someone's actual name: judged by the name rule below
    if (p.length < MIN_ALIAS_LENGTH || share(p) > ALIAS_GENERIC_SHARE) ignoredSet.add(p);
  }
  // Any one-word phrase (names included) that is a common word or a street/place name means something else.
  for (const p of all) if (!p.includes(" ") && (common.has(p) || /^\d+$/.test(p))) ignoredSet.add(p);
  for (const p of ownNames) if (!p.includes(" ") && share(p) > GENERIC_SHARE) ignoredSet.add(p);
  const ignored = [...ignoredSet].sort();

  // Pass 2: count documents per candidate using only the specific phrases.
  const owners = new Map<string, number[]>();
  cands.forEach((c, i) => {
    for (const p of phrasesOf(c)) if (!ignoredSet.has(p)) (owners.get(p) ?? owners.set(p, []).get(p)!).push(i);
  });
  const counts = cands.map(() => 0);
  for (const seen of phrasesPerDoc(docs, new Set(owners.keys()))) {
    const hit = new Set<number>();
    for (const p of seen) for (const i of owners.get(p)!) hit.add(i);
    for (const i of hit) counts[i]++;
  }
  return { counts, ignored };
}
