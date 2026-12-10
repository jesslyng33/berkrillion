export type Tier = 10 | 15 | 30 | 60 | 85 | 100;
export type PackId = "eats" | "lore" | "hills" | "gilman";
export type CategoryId = "eats" | "coffee" | "campus" | "lore" | "outdoors" | "culture" | "life" | "academic" | "clubs" | "people" | "greek" | "food" | "location" | "bayarea";

export interface Entity {
  name: string;
  pts: Tier;
  note: string;
  aliases: string[];
}

export interface Prompt {
  id: string;
  category: CategoryId;
  pack: PackId;
  text: string;
  entities: Entity[];
}

export const e = (name: string, pts: Tier, note: string, ...aliases: string[]): Entity => ({
  name,
  pts,
  note,
  aliases,
});
