/**
 * BERKRILLION prompt dataset: questions from ./questions.ts joined with answers from
 * ./answers/<category>.json (keyed by prompt id).
 *
 * Answer files store the original 1–100 rarity; it is bucketed into point tiers here:
 * <=10 -> 10, <=25 -> 15, <=50 -> 35, <=75 -> 65, <=92 -> 85, else 100.
 * Prompts with no answers go to UPCOMING_PROMPTS and are not playable.
 */
import type { CategoryId, Entity, Prompt, Tier } from "./schema";
import { QUESTIONS } from "./questions";
import academic from "./answers/academic.json";
import bayarea from "./answers/bayarea.json";
import clubs from "./answers/clubs.json";
import food from "./answers/food.json";
import greek from "./answers/greek.json";
import location from "./answers/location.json";
import people from "./answers/people.json";

/** One answer as written in an answers/*.json file. */
export interface RawAnswer {
  name: string;
  rarity: number;
  note?: string;
  aliases?: string[];
}

type AnswerFile = Record<string, unknown>;

const ANSWER_FILES: Partial<Record<CategoryId, AnswerFile>> = {
  academic,
  bayarea,
  clubs,
  food,
  greek,
  location,
  people,
};

export function rarityToTier(rarity: number): Tier {
  if (rarity <= 10) return 10;
  if (rarity <= 25) return 15;
  if (rarity <= 50) return 35;
  if (rarity <= 75) return 65;
  if (rarity <= 92) return 85;
  return 100;
}

function isRawAnswer(a: unknown): a is RawAnswer {
  if (!a || typeof a !== "object") return false;
  const r = a as Record<string, unknown>;
  return (
    typeof r.name === "string" &&
    r.name.trim() !== "" &&
    typeof r.rarity === "number" &&
    r.rarity >= 1 &&
    r.rarity <= 100 &&
    (r.note === undefined || typeof r.note === "string") &&
    (r.aliases === undefined || (Array.isArray(r.aliases) && r.aliases.every((s) => typeof s === "string")))
  );
}

/** Reads and validates the answers for one prompt; fails loudly on bad data so it's caught at build time. */
function entitiesFor(category: CategoryId, id: string): Entity[] {
  const file = ANSWER_FILES[category];
  if (!file) throw new Error(`No answers file for category "${category}" (expected src/data/answers/${category}.json)`);
  const raw = file[id] ?? [];
  if (!Array.isArray(raw)) throw new Error(`answers/${category}.json → "${id}" must be an array`);
  return raw.map((a, i) => {
    if (!isRawAnswer(a)) {
      throw new Error(`answers/${category}.json → "${id}"[${i}] is invalid: ${JSON.stringify(a)}`);
    }
    return { name: a.name, pts: rarityToTier(a.rarity), note: a.note ?? "", aliases: a.aliases ?? [] };
  });
}

function checkForOrphanAnswers(): void {
  const known = new Set(QUESTIONS.map((q) => q.id));
  for (const [category, file] of Object.entries(ANSWER_FILES)) {
    for (const id of Object.keys(file ?? {})) {
      if (!known.has(id)) throw new Error(`answers/${category}.json has answers for unknown prompt id "${id}"`);
    }
  }
}

checkForOrphanAnswers();

const ALL_PROMPTS: Prompt[] = QUESTIONS.map((q) => ({ ...q, entities: entitiesFor(q.category, q.id) }));

export const BERKELEY_PROMPTS: Prompt[] = ALL_PROMPTS.filter((p) => p.entities.length > 0);

export const UPCOMING_PROMPTS: Prompt[] = ALL_PROMPTS.filter((p) => p.entities.length === 0);

export const TOTAL_ENTITIES: number = BERKELEY_PROMPTS.reduce((acc, p) => acc + p.entities.length, 0);
