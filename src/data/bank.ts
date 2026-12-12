/**
 * The prompt bank: every question joined with its answers, in the one fixed order the daily asks them.
 *
 *   prompts/upcoming.json        questions not asked yet, IN ASKING ORDER (edit order here)
 *   prompts/used.json            questions already asked, each marked with `usedOn`
 *   prompts/days.json            exactly which prompt ids went out on each past day
 *   answers/upcoming/<cat>.json  answers for upcoming questions, keyed by prompt id
 *   answers/used/<cat>.json      answers for used questions, keyed by prompt id
 *
 * `npm run prompts:archive` moves each day's questions and answers from upcoming/ to used/ once
 * that day arrives. Moving never changes what any day shows (see src/lib/daily/schedule.ts).
 * Research notes behind the answers live in /research/answers/.
 */
import { LAUNCH_DATE, addDays } from "@/lib/daily/calendar";
import { CATEGORY_IDS, LIVE_AREAS, PACK_IDS, type CategoryId, type Entity, type LiveCheck, type PlayedDay, type Prompt, type Question, type Tier, type UsedQuestion } from "./schema";
import upcomingQuestions from "./prompts/upcoming.json";
import usedQuestions from "./prompts/used.json";
import playedDays from "./prompts/days.json";
import upAcademic from "./answers/upcoming/academic.json";
import upBayarea from "./answers/upcoming/bayarea.json";
import upClubs from "./answers/upcoming/clubs.json";
import upFood from "./answers/upcoming/food.json";
import upGreek from "./answers/upcoming/greek.json";
import upLocation from "./answers/upcoming/location.json";
import upPeople from "./answers/upcoming/people.json";
import usedAcademic from "./answers/used/academic.json";
import usedBayarea from "./answers/used/bayarea.json";
import usedClubs from "./answers/used/clubs.json";
import usedFood from "./answers/used/food.json";
import usedGreek from "./answers/used/greek.json";
import usedLocation from "./answers/used/location.json";
import usedPeople from "./answers/used/people.json";

export type Bucket = "upcoming" | "used";

type AnswerFile = Record<string, unknown>;

const ANSWER_FILES: Record<Bucket, Partial<Record<CategoryId, AnswerFile>>> = {
  upcoming: { academic: upAcademic, bayarea: upBayarea, clubs: upClubs, food: upFood, greek: upGreek, location: upLocation, people: upPeople },
  used: { academic: usedAcademic, bayarea: usedBayarea, clubs: usedClubs, food: usedFood, greek: usedGreek, location: usedLocation, people: usedPeople },
};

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

function readQuestion(raw: unknown, file: string, i: number): Question {
  const q = (raw ?? {}) as Record<string, unknown>;
  if (!isStr(q.id) || !isOneOf(CATEGORY_IDS, q.category) || !isOneOf(PACK_IDS, q.pack) || !isStr(q.text)) {
    throw new Error(`prompts/${file} [${i}] is invalid: ${JSON.stringify(raw)}`);
  }
  if (q.live !== undefined && !isLive(q.live)) throw new Error(`prompts/${file} [${i}] "${q.id}" has an invalid "live": ${JSON.stringify(q.live)}`);
  return { id: q.id, category: q.category, pack: q.pack, text: q.text, ...(q.live !== undefined ? { live: q.live as LiveCheck | false } : {}) };
}

function readUsedQuestion(raw: unknown, i: number): UsedQuestion {
  const usedOn = (raw as Record<string, unknown> | null)?.usedOn;
  if (typeof usedOn !== "string" || !DATE_RE.test(usedOn)) throw new Error(`prompts/used.json [${i}] needs a "usedOn" date`);
  return { ...readQuestion(raw, "used.json", i), usedOn };
}

/** Reads and validates the answers for one prompt; fails loudly on bad data so it's caught at build time. */
function entitiesFor(bucket: Bucket, q: Question): Entity[] {
  const file = ANSWER_FILES[bucket][q.category];
  const where = `answers/${bucket}/${q.category}.json`;
  if (!file) throw new Error(`No answers file for category "${q.category}" (expected src/data/${where})`);
  const raw = file[q.id] ?? [];
  if (!Array.isArray(raw)) throw new Error(`${where} → "${q.id}" must be an array`);
  return raw.map((a, i) => {
    if (!isRawAnswer(a)) throw new Error(`${where} → "${q.id}"[${i}] is invalid: ${JSON.stringify(a)}`);
    return { name: a.name, pts: TIER_POINTS[a.tier], note: a.note ?? "", aliases: a.aliases ?? [] };
  });
}

/** Answers must sit in the same bucket as their question, so used/ really is everything that was asked. */
function checkAnswerPlacement(byBucket: Record<Bucket, readonly Question[]>): void {
  for (const bucket of ["upcoming", "used"] as const) {
    const known = new Set(byBucket[bucket].map((q) => q.id));
    for (const [category, file] of Object.entries(ANSWER_FILES[bucket])) {
      for (const id of Object.keys(file ?? {})) {
        if (!known.has(id)) throw new Error(`answers/${bucket}/${category}.json has answers for "${id}", which is not in prompts/${bucket}.json`);
      }
    }
  }
}

/** Past days must run day by day from launch, and only name known prompts. */
function readPlayedDays(raw: unknown, knownIds: ReadonlySet<string>): PlayedDay[] {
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

const UPCOMING_QUESTIONS: Question[] = (upcomingQuestions as unknown[]).map((q, i) => readQuestion(q, "upcoming.json", i));
const USED_QUESTIONS: UsedQuestion[] = (usedQuestions as unknown[]).map(readUsedQuestion);

const seen = new Set<string>();
for (const q of [...USED_QUESTIONS, ...UPCOMING_QUESTIONS]) {
  if (seen.has(q.id)) throw new Error(`Prompt id "${q.id}" appears twice across prompts/used.json and prompts/upcoming.json`);
  seen.add(q.id);
}
checkAnswerPlacement({ upcoming: UPCOMING_QUESTIONS, used: USED_QUESTIONS });

const toPrompt = (bucket: Bucket) => (q: Question): Prompt => ({
  id: q.id,
  category: q.category,
  pack: q.pack,
  text: q.text,
  ...(q.live !== undefined ? { live: q.live } : {}),
  entities: entitiesFor(bucket, q),
});

/** Prompts already asked, in the order they were asked. */
export const USED_PROMPTS: Prompt[] = USED_QUESTIONS.map(toPrompt("used"));
/** Prompts not asked yet, in the order they will be asked (including ones still waiting for answers). */
export const UPCOMING_PROMPTS: Prompt[] = UPCOMING_QUESTIONS.map(toPrompt("upcoming"));
/** Every prompt in canonical order: used first, then upcoming. */
export const ALL_PROMPTS: Prompt[] = [...USED_PROMPTS, ...UPCOMING_PROMPTS];

const hasAnswers = (p: Prompt) => p.entities.length > 0;

/** Every prompt that can be played (has answers), in canonical order. */
export const BERKELEY_PROMPTS: Prompt[] = ALL_PROMPTS.filter(hasAnswers);
/** Upcoming prompts with no answers yet: skipped by the daily until answers are added. */
export const UNANSWERED_PROMPTS: Prompt[] = UPCOMING_PROMPTS.filter((p) => !hasAnswers(p));
/** The daily's queue of fresh prompts, in asking order. */
export const QUEUE_PROMPTS: Prompt[] = UPCOMING_PROMPTS.filter(hasAnswers);

export const PROMPTS_BY_ID: ReadonlyMap<string, Prompt> = new Map(ALL_PROMPTS.map((p) => [p.id, p]));
export const PLAYED_DAYS: PlayedDay[] = readPlayedDays(playedDays, seen);

export const TOTAL_ENTITIES: number = BERKELEY_PROMPTS.reduce((acc, p) => acc + p.entities.length, 0);
