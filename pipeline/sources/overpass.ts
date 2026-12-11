/**
 * OpenStreetMap places via the Overpass API.
 * Uses the area's OSM relation id (not its name), so "Berkeley" never matches Berkeley, IL or MO.
 * Chains with several locations collapse into one candidate with a `locations` count.
 */
import { fetchJson } from "../http";
import { norm, uniq } from "../text";
import type { Candidate } from "../types";

/** Main server first (so its cached responses keep hitting), then public mirrors when it refuses or is busy. */
export const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const AREA_OFFSET = 3_600_000_000; // Overpass area id = relation id + 3.6e9
const WAY_AREA_OFFSET = 2_400_000_000; // … and way id + 2.4e9

/** Overpass area id for a relation or a closed way. */
export function areaId(area: { areaRelation?: number; areaWay?: number }): number {
  if (area.areaRelation && !area.areaWay) return AREA_OFFSET + area.areaRelation;
  if (area.areaWay && !area.areaRelation) return WAY_AREA_OFFSET + area.areaWay;
  throw new Error("overpass source needs exactly one of areaRelation / areaWay");
}

interface OsmElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
}

export function buildQuery(area: number | { areaRelation?: number; areaWay?: number }, selectors: string[]): string {
  const id = typeof area === "number" ? AREA_OFFSET + area : areaId(area);
  const parts = selectors.map((s) => `nwr${s}(area.a);`).join("");
  return `[out:json][timeout:120];area(id:${id})->.a;(${parts});out tags;`;
}

/** Pure: Overpass JSON → candidates (named places only, chains merged). */
export function parseOverpass(json: { elements?: OsmElement[] }): Candidate[] {
  const byName = new Map<string, Candidate>();
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    const name = t.name?.trim();
    if (!name) continue;
    const key = norm(name);
    if (!key) continue;
    const aliases = [t.alt_name, t.short_name, t.official_name, t["name:en"]]
      .flatMap((a) => (a ? a.split(";") : []))
      .map((a) => a.trim())
      .filter((a) => a && norm(a) !== key);
    const osmId = `${el.type}/${el.id}`;
    const existing = byName.get(key);
    if (existing) {
      existing.attrs.locations = Number(existing.attrs.locations) + 1;
      existing.attrs.tagCount = Math.max(Number(existing.attrs.tagCount), Object.keys(t).length);
      existing.aliases = uniq([...existing.aliases, ...aliases]);
      existing.ids.wikidata ??= t.wikidata ?? t["brand:wikidata"];
      existing.ids.wikipedia ??= wikiTitle(t.wikipedia ?? t["brand:wikipedia"]);
      continue;
    }
    byName.set(key, {
      name,
      aliases,
      ids: { osm: osmId, wikidata: t.wikidata ?? t["brand:wikidata"], wikipedia: wikiTitle(t.wikipedia ?? t["brand:wikipedia"]) },
      attrs: { tagCount: Object.keys(t).length, locations: 1, kind: t.amenity ?? t.shop ?? t.leisure ?? t.tourism ?? "" },
      sourceUrl: `https://www.openstreetmap.org/${osmId}`,
    });
  }
  return [...byName.values()];
}

/** OSM stores "en:Title"; keep English titles only. */
function wikiTitle(tag?: string): string | undefined {
  if (!tag) return undefined;
  const m = tag.match(/^en:(.+)$/);
  return m ? m[1].trim() : undefined;
}

export async function overpass(area: number | { areaRelation?: number; areaWay?: number }, selectors: string[]): Promise<Candidate[]> {
  const query = buildQuery(area, selectors);
  const errors: string[] = [];
  for (const endpoint of ENDPOINTS) {
    try {
      const json = await fetchJson<{ elements: OsmElement[] }>(endpoint, {
        method: "POST",
        body: `data=${encodeURIComponent(query)}`,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        ttlDays: 14,
      });
      return parseOverpass(json);
    } catch (err) {
      errors.push(`${new URL(endpoint).hostname}: ${(err as Error).message}`);
    }
  }
  throw new Error(`All Overpass servers failed — ${errors.join("; ")}`);
}
