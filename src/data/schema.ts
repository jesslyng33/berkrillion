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

/** Where a Google Places live check searches (rectangles in src/lib/game/places.ts). */
export const LIVE_AREAS = ["berkeley", "downtown_berkeley", "oakland", "sf", "bay_area"] as const;
export type LiveArea = (typeof LIVE_AREAS)[number];

/**
 * A prompt's live check: one more chance for a guess its answer list doesn't have (see src/lib/game/live.ts).
 * - google_places: a real place in `area` with any of `types` (Google place types; "*" is a wildcard, "*_restaurant").
 * - wikidata: a real thing matching `where`, a SPARQL condition on ?item ($alum, $staff, … are shorthands).
 * `pts` is what a confirmed answer scores (default 85).
 */
export type LiveCheck =
  | { source: "google_places"; types: string[]; area: LiveArea; pts?: Tier }
  | { source: "wikidata"; where: string; pts?: Tier };

/** A question as written in src/data/prompts/*.json, before its answers are joined in. */
export interface Question {
  id: string;
  category: CategoryId;
  pack: PackId;
  text: string;
  /** The daily slot it is asked in, when that isn't its own category's (a people prompt filling the food slot). */
  slot?: CategoryId;
  /** Its live check, or false for "decided: none". Omitted means no live check. */
  live?: LiveCheck | false;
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
