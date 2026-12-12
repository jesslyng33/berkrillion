import "server-only";
import type { LiveArea } from "@/data/schema";
import { AREAS } from "@/lib/game/places";

/**
 * Google Places API (New) Text Search, limited to one live-check area. Server only: the key never reaches the browser.
 * Google's terms allow storing only the place id, so callers keep that and nothing else from the response.
 */

export interface GooglePlace {
  id: string;
  name: string;
  types: string[];
  businessStatus?: string;
}

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
/** Only what the check needs. Fewer fields keep each request in a cheaper price tier. */
const FIELD_MASK = "places.id,places.displayName,places.types,places.businessStatus";

export const placesKey = (): string | undefined => process.env.GOOGLE_PLACES_API_KEY?.trim() || undefined;

/** Up to 5 places in `area` for a name. Throws on any API or network error. */
export async function searchPlaces(query: string, area: LiveArea, key: string): Promise<GooglePlace[]> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELD_MASK },
    body: JSON.stringify({ textQuery: query, pageSize: 5, languageCode: "en", locationRestriction: { rectangle: AREAS[area] } }),
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Places ${res.status}: ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    places?: { id: string; displayName?: { text?: string }; types?: string[]; businessStatus?: string }[];
  };
  return (json.places ?? []).map((p) => ({ id: p.id, name: p.displayName?.text ?? "", types: p.types ?? [], businessStatus: p.businessStatus }));
}
