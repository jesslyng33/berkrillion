/**
 * The prompt bank: every question joined with its answers, in the one fixed order the daily asks them.
 *
 *   prompts/upcoming.json        questions not asked yet, IN ASKING ORDER (edit order here)
 *   prompts/used.json            questions already asked, each marked with `usedOn`
 *   prompts/days.json            exactly which prompt ids went out on each past day
 *   answers/upcoming/<cat>.json  answers for upcoming questions, keyed by prompt id
 *   answers/used/<cat>.json      answers for used questions, keyed by prompt id
 *
 * These files are not in git (the repo is public). They live in Supabase and are edited locally:
 * `npm run content:pull` / `npm run content:push` (scripts/content.ts). Nothing here imports them: buildBank()
 * takes them already parsed, from disk (src/lib/content/localFiles.ts) or Supabase (src/lib/content/server.ts).
 * The browser never gets this module or any answer: guesses are judged by /api/judge.
 */
import { LAUNCH_DATE, addDays } from "@/lib/daily/calendar";
import { BUCKETS, CONTENT_CATEGORIES, type Bucket, type ContentCategory, type ContentFiles } from "@/lib/content/types";
import { CATEGORY_IDS, LIVE_AREAS, PACK_IDS, type Entity, type LiveCheck, type PlayedDay, type Prompt, type Question, type Tier, type UsedQuestion } from "./schema";

export type { Bucket };



/** One answer as written in an answers/**.json file. */
export interface RawAnswer {
  name: string;
  tier: TierName;
  note?: string;
  aliases?: string[];
  /** URL that confirms the answer (not shown in the game). */
  source?: string;
  /** Official website, for clubs and other organizations. */
  website?: string;
}

export const TIER_POINTS = {
  "One in a Krillion": 100,
  "Deep Cut": 85,
  Rare: 60,
  Schooler: 30,
  "Too Clever": 15,
  Plankton: 10,
} as const satisfies Record<string, Tier>;

export type TierName = keyof typeof TIER_POINTS;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isTierName = (t: unknown): t is TierName => typeof t === "string" && Object.hasOwn(TIER_POINTS, t);
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
export const isContentCategory = (c: string): c is ContentCategory => isOneOf(CONTENT_CATEGORIES, c);

function isRawAnswer(a: unknown): a is RawAnswer {
  if (!a || typeof a !== "object") return false;
  const r = a as Record<string, unknown>;
  return (
    isStr(r.name) &&
    isTierName(r.tier) &&
    (r.source === undefined || typeof r.source === "string") &&
    (r.website === undefined || typeof r.website === "string") &&
    (r.note === undefined || typeof r.note === "string") &&
    (r.aliases === undefined || (Array.isArray(r.aliases) && r.aliases.every((s) => typeof s === "string")))
  );
}

const TIERS: readonly Tier[] = [10, 15, 30, 60, 85, 100];

/** A prompt's "live" setting: false, or a well-formed live check. Anything else is a data error. */
function isLive(v: unknown): v is LiveCheck | false {
  if (v === false) return true;
  if (!v || typeof v !== "object") return false;
  const l = v as Record<string, unknown>;
  if (l.pts !== undefined && !TIERS.includes(l.pts as Tier)) return false;
  if (l.source === "google_places") {
    return Array.isArray(l.types) && l.types.length > 0 && l.types.every((t) => typeof t === "string" && /^[a-z_*]+$/.test(t)) && isOneOf(LIVE_AREAS, l.area);
  }
  return l.source === "wikidata" && isStr(l.where);
}

export function readQuestion(raw: unknown, file: string, i: number): Question {
  const q = (raw ?? {}) as Record<string, unknown>;
  if (!isStr(q.id) || !isOneOf(CATEGORY_IDS, q.category) || !isOneOf(PACK_IDS, q.pack) || !isStr(q.text)) {
    throw new Error(`prompts/${file} [${i}] is invalid: ${JSON.stringify(raw)}`);
  }
  if (q.live !== undefined && !isLive(q.live)) throw new Error(`prompts/${file} [${i}] "${q.id}" has an invalid "live": ${JSON.stringify(q.live)}`);
  if (q.slot !== undefined && !isOneOf(CATEGORY_IDS, q.slot)) throw new Error(`prompts/${file} [${i}] "${q.id}" has an invalid "slot": ${JSON.stringify(q.slot)}`);
  return { id: q.id, category: q.category, pack: q.pack, text: q.text, ...(q.slot !== undefined ? { slot: q.slot } : {}), ...(q.live !== undefined ? { live: q.live as LiveCheck | false } : {}) };
}

export function readUsedQuestion(raw: unknown, i: number): UsedQuestion {
  const usedOn = (raw as Record<string, unknown> | null)?.usedOn;
  if (typeof usedOn !== "string" || !DATE_RE.test(usedOn)) throw new Error(`prompts/used.json [${i}] needs a "usedOn" date`);
  return { ...readQuestion(raw, "used.json", i), usedOn };
}

/** Validates one prompt's answer list (as written in its answers file); fails loudly on bad data. */
export function entitiesFrom(raw: unknown, where: string): Entity[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${where} must be an array`);
  return raw.map((a, i) => {
    if (!isRawAnswer(a)) throw new Error(`${where}[${i}] is invalid: ${JSON.stringify(a)}`);
    return { name: a.name, pts: TIER_POINTS[a.tier], note: a.note ?? "", aliases: a.aliases ?? [] };
  });
}

/** Answers must sit in the same bucket as their question, so used/ really is everything that was asked. */
function checkAnswerPlacement(answers: ContentFiles["answers"], byBucket: Record<Bucket, readonly Question[]>): void {
  for (const bucket of BUCKETS) {
    const known = new Set(byBucket[bucket].map((q) => q.id));
    for (const category of CONTENT_CATEGORIES) {
      for (const id of Object.keys(answers[bucket][category] ?? {})) {
        if (!known.has(id)) throw new Error(`answers/${bucket}/${category}.json has answers for "${id}", which is not in prompts/${bucket}.json`);
      }
    }
  }
}

/** Past days must run day by day from launch, and only name known prompts. */
export function readPlayedDays(raw: unknown, knownIds: ReadonlySet<string>): PlayedDay[] {
  if (!Array.isArray(raw)) throw new Error("prompts/days.json must be an array");
  return raw.map((d, i) => {
    const day = (d ?? {}) as Record<string, unknown>;
    const expected = addDays(LAUNCH_DATE, i);
    if (day.date !== expected) throw new Error(`prompts/days.json [${i}] should be ${expected}, got ${JSON.stringify(day.date)}`);
    if (!Array.isArray(day.ids) || !day.ids.every((id) => typeof id === "string" && knownIds.has(id))) {
      throw new Error(`prompts/days.json ${expected} lists an unknown prompt id`);
    }
    return { date: expected, ids: day.ids as string[] };
  });
}

export interface Questions {
  upcoming: Question[];
  used: UsedQuestion[];
}

/** Validates both question lists and checks no id appears twice. */
export function readQuestions(upcoming: unknown, used: unknown): Questions {
  const asList = (v: unknown, file: string): unknown[] => {
    if (!Array.isArray(v)) throw new Error(`prompts/${file} must be an array`);
    return v;
  };
  const result = {
    upcoming: asList(upcoming, "upcoming.json").map((q, i) => readQuestion(q, "upcoming.json", i)),
    used: asList(used, "used.json").map(readUsedQuestion),
  };
  const seen = new Set<string>();
  for (const q of [...result.used, ...result.upcoming]) {
    if (seen.has(q.id)) throw new Error(`Prompt id "${q.id}" appears twice across prompts/used.json and prompts/upcoming.json`);
    seen.add(q.id);
  }
  return result;
}

export const toPrompt = (q: Question, entities: Entity[]): Prompt => ({
  id: q.id,
  category: q.category,
  pack: q.pack,
  text: q.text,
  ...(q.slot !== undefined ? { slot: q.slot } : {}),
  ...(q.live !== undefined ? { live: q.live } : {}),
  entities,
});

export interface Bank {
  /** Prompts already asked, in the order they were asked. */
  usedPrompts: Prompt[];
  /** Prompts not asked yet, in the order they will be asked (including ones still waiting for answers). */
  upcomingPrompts: Prompt[];
  /** Every prompt in canonical order: used first, then upcoming. */
  allPrompts: Prompt[];
  /** Every prompt that can be played (has answers), in canonical order. */
  playablePrompts: Prompt[];
  /** Upcoming prompts with no answers yet: skipped by the daily until answers are added. */
  unansweredPrompts: Prompt[];
  /** The daily's queue of fresh prompts, in asking order. */
  queuePrompts: Prompt[];
  promptsById: ReadonlyMap<string, Prompt>;
  playedDays: PlayedDay[];
  totalEntities: number;
}

/** Validates the source files and joins every question with its answers. Throws on bad data. */
export function buildBank(files: ContentFiles): Bank {
  const questions = readQuestions(files.upcoming, files.used);
  checkAnswerPlacement(files.answers, questions);
  const join = (bucket: Bucket) => (q: Question) => {
    if (!isContentCategory(q.category)) throw new Error(`No answers file for category "${q.category}" (expected src/data/answers/${bucket}/${q.category}.json)`);
    return toPrompt(q, entitiesFrom(files.answers[bucket][q.category]?.[q.id], `answers/${bucket}/${q.category}.json → "${q.id}"`));
  };
  const usedPrompts = questions.used.map(join("used"));
  const upcomingPrompts = questions.upcoming.map(join("upcoming"));
  const allPrompts = [...usedPrompts, ...upcomingPrompts];
  const hasAnswers = (p: Prompt) => p.entities.length > 0;
  const playablePrompts = allPrompts.filter(hasAnswers);
  return {
    usedPrompts,
    upcomingPrompts,
    allPrompts,
    playablePrompts,
    unansweredPrompts: upcomingPrompts.filter((p) => !hasAnswers(p)),
    queuePrompts: upcomingPrompts.filter(hasAnswers),
    promptsById: new Map(allPrompts.map((p) => [p.id, p])),
    playedDays: readPlayedDays(files.days, new Set(allPrompts.map((p) => p.id))),
    totalEntities: playablePrompts.reduce((acc, p) => acc + p.entities.length, 0),
  };
}
