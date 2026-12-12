/**
 * Live Google Places check for place prompts ("Name a Berkeley boba or coffee spot").
 *
 * When a guess isn't on the list, the server asks Google Places whether a real place by that name is in Berkeley and
 * is the right kind of place for the prompt. A real one scores PLACES_PTS (it wasn't on the list, so it's a deep cut).
 *
 * This file is pure (no network): which prompts take the check, what kind of place each accepts, and whether a
 * Google result is really what the player typed. The request itself is in src/app/api/places/route.ts.
 */
import type { Tier } from "@/data/schema";
import { levenshtein, normalizeTokens } from "./resolver";

/** Points for a place Google confirms but the list doesn't have: Senior. */
export const PLACES_PTS: Tier = 85;

/** Berkeley, as Google's search rectangle. Same box the Overture pipeline source uses. */
export const BERKELEY_BOX = { low: { latitude: 37.84, longitude: -122.33 }, high: { latitude: 37.91, longitude: -122.23 } };

const RESTAURANT = /^(restaurant|.+_restaurant|meal_takeaway|fast_food_restaurant|food_court|deli|sandwich_shop|diner)$/;
const CAFE = /^(cafe|coffee_shop|tea_house|bubble_tea_store|juice_shop|cafeteria|internet_cafe|cat_cafe|dog_cafe)$/;
const DESSERT = /^(.*dessert.*|ice_cream_shop|bakery|donut_shop|chocolate_shop|candy_store|confectionery|cake_shop|pastry_shop|acai_shop|bagel_shop)$/;

/**
 * Prompts that take the live check, and the Google place types each accepts (any one of a place's types).
 * Types: https://developers.google.com/maps/documentation/places/web-service/place-types (Table A).
 */
export const PLACE_PROMPTS: Readonly<Record<string, RegExp>> = {
  "food-berkeley-food-spot": new RegExp(`${RESTAURANT.source}|${CAFE.source}|${DESSERT.source}|^(food|food_store|market)$`),
  "food-berkeley-restaurant": RESTAURANT,
  "food-berkeley-boba-or-coffee-spot": CAFE,
  "food-berkeley-bar-or-late-night-spot": new RegExp(`^(bar|pub|night_club|wine_bar|cocktail_bar|sports_bar|lounge_bar|brewery|brewpub|beer_garden|bar_and_grill)$|${RESTAURANT.source}`),
  "food-berkeley-pizza-or-dessert-spot": new RegExp(`^pizza.*|.*_pizza.*$|${DESSERT.source}`),
  "food-berkeley-dining-hall-or-grocery-store": /^(grocery_store|supermarket|convenience_store|market|food_store|asian_grocery_store|health_food_store|butcher_shop|cafeteria|farmers_market)$/,
  "location-berkeley-store": /^(store|.+_store|shopping_mall|market|book_store|thrift_store)$/,
  "location-berkeley-library-or-study-spot": new RegExp(`^(library|university|study_hall|coworking_space)$|${CAFE.source}`),
};

export const isPlacePrompt = (promptId: string): boolean => Object.hasOwn(PLACE_PROMPTS, promptId);

/** The key a guess is saved under: its normalized words ("The Cheese Board!" → "cheese board"). */
export function placeKey(raw: string): string {
  return normalizeTokens(raw).join(" ");
}

/** Whether a Google place is the kind of place this prompt asks for. */
export function typeFits(promptId: string, types: readonly string[]): boolean {
  const re = PLACE_PROMPTS[promptId];
  return !!re && types.some((t) => re.test(t));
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
