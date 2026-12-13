/**
 * Live Google Places check for place prompts ("Name a Berkeley boba or coffee spot").
 *
 * When a guess isn't on the list, the server asks Google Places whether a real place by that name is in the prompt's
 * area and is one of the prompt's place types (each prompt's "live" setting in src/data/prompts/upcoming.json).
 *
 * This file is pure (no network): the search areas, the type check, and whether a Google result is really what the
 * player typed. The request itself is in src/lib/live/google.ts.
 */
import type { LiveArea } from "@/data/schema";
import { levenshtein, normalizeTokens } from "./resolver";

/** Google search rectangles for each live-check area. Berkeley matches the Overture pipeline source's box. */
export const AREAS: Readonly<Record<LiveArea, { low: { latitude: number; longitude: number }; high: { latitude: number; longitude: number } }>> = {
  berkeley: { low: { latitude: 37.84, longitude: -122.33 }, high: { latitude: 37.91, longitude: -122.23 } },
  // Downtown Berkeley, generously: a few blocks past its edges (Blake St to Virginia St, Grant St to Telegraph Ave),
  // so a real downtown spot is never turned away for sitting on the line.
  downtown_berkeley: { low: { latitude: 37.862, longitude: -122.277 }, high: { latitude: 37.8775, longitude: -122.2585 } },
  oakland: { low: { latitude: 37.7, longitude: -122.34 }, high: { latitude: 37.89, longitude: -122.11 } },
  sf: { low: { latitude: 37.7, longitude: -122.52 }, high: { latitude: 37.84, longitude: -122.35 } },
  // The nine Bay Area counties, roughly: Gilroy to Cloverdale, the coast to Fairfield.
  bay_area: { low: { latitude: 36.89, longitude: -123.54 }, high: { latitude: 38.86, longitude: -121.2 } },
};

const asRegex = (pattern: string): RegExp => new RegExp(`^${pattern.replace(/\*/g, ".*")}$`);

/** Whether a Google place has any of the prompt's place types. "*" in a type is a wildcard: "*_restaurant", "*". */
export function typeFits(patterns: readonly string[], placeTypes: readonly string[]): boolean {
  const res = patterns.map(asRegex);
  return placeTypes.some((t) => res.some((re) => re.test(t)));
}

/** Words that don't tell two places apart ("Peet's Coffee" is "Peet's"); a guess made only of these never matches. */
const GENERIC = new Set(["and", "restaurant", "cafe", "coffee", "tea", "bar", "grill", "eatery", "shop", "store", "co", "company", "inc", "llc", "berkeley", "ca", "of"]);

/** Latin words only, plural "s" dropped, so "Dumplings Family" and "Dumpling Family" compare equal. */
function words(raw: string): string[] {
  const latin = raw.replace(/[^\p{Script=Latin}\p{N}\s&'’.-]+/gu, " ").replace(/\s[-–—|:]\s.*$/, "");
  return normalizeTokens(latin).map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/**
 * Whether Google's place name is what the player typed, not just something like it: Google's search is loose and
 * returns "Dumpling Time" for "dumplings family". It matches when, ignoring generic words, the two have the same
 * words; or spelled without spaces they are the same up to one typo ("chahalo" = "ChaHalo 茶话弄 - Berkeley").
 */
export function nameFits(typed: string, placeName: string): boolean {
  const t = words(typed);
  const p = words(placeName);
  const tSig = t.filter((w) => !GENERIC.has(w));
  const pSig = p.filter((w) => !GENERIC.has(w));
  if (!tSig.length || tSig.join("").length < 3) return false;
  const squashT = tSig.join("");
  const squashP = pSig.join("");
  if (squashT === squashP) return true;
  if (squashT.length >= 6 && squashP.length >= 6 && levenshtein(squashT, squashP) <= 1) return true;
  const setT = new Set(tSig);
  return pSig.length > 0 && pSig.length === setT.size && pSig.every((w) => setT.has(w));
}
