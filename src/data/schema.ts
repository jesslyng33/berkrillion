export type Tier = 10 | 15 | 30 | 60 | 85 | 100;

export const PACK_IDS = ["eats", "lore", "hills", "gilman"] as const;
export type PackId = (typeof PACK_IDS)[number];

export const CATEGORY_IDS = [
  "eats",
  "coffee",
  "campus",
  "lore",
  "outdoors",
  "culture",
  "life",
  "academic",
  "clubs",
  "people",
  "greek",
  "food",
  "location",
  "bayarea",
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export interface Entity {
  name: string;
  pts: Tier;
  note: string;
  aliases: string[];
}

/** A question as written in src/data/prompts/*.json, before its answers are joined in. */
export interface Question {
  id: string;
  category: CategoryId;
  pack: PackId;
  text: string;
}

/** A question that has been asked: lives in src/data/prompts/used.json. */
export interface UsedQuestion extends Question {
  /** The first daily date it was asked on (YYYY-MM-DD, Pacific). */
  usedOn: string;
}

export interface Prompt extends Question {
  entities: Entity[];
}

/** One daily puzzle that has already gone out: the exact prompt ids, in play order. */
export interface PlayedDay {
  date: string;
  ids: string[];
}

export const e = (name: string, pts: Tier, note: string, ...aliases: string[]): Entity => ({
  name,
  pts,
  note,
  aliases,
});
