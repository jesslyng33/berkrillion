import type { Question, Tier } from "@/data/schema";

/**
 * What /api/judge says about one guess. The browser never has the answer lists: this is all it learns.
 * - match:   it scores. `via: "live"` means a live check (Google Places / Wikidata) confirmed an answer the list lacks.
 * - suggest: a near miss: "Did you mean <name>?". Nothing scores until the player sends that name.
 * - miss:    not on the list (and not confirmed by a live check).
 */
export type Verdict =
  | {
      kind: "match";
      name: string;
      pts: Tier;
      note: string;
      via: "bank" | "live";
      /** How many other players' saved climbs that day gave this same answer. Null/absent when unknown. */
      others?: number | null;
    }
  | { kind: "suggest"; name: string }
  | { kind: "miss" };

/** A prompt as the browser gets it from /api/day: the question only, no answers. */
export type PublicPrompt = Pick<Question, "id" | "category" | "pack" | "text">;

export const toPublicPrompt = (q: Question): PublicPrompt => ({ id: q.id, category: q.category, pack: q.pack, text: q.text });
