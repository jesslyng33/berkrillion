/**
 * Overture Maps places: an open places dataset (Meta, Microsoft, Foursquare and others), much fuller than
 * OpenStreetMap for small shops and new openings. License CDLA-Permissive-2.0 (some sources Apache-2.0), so
 * results may be stored in the answer files; credit "Overture Maps Foundation" (see pipeline/README.md).
 *
 * There is no API: each monthly release is a set of GeoParquet files on a public S3 bucket. DuckDB reads only
 * the row groups inside the spec's bounding box, so a city takes a few seconds and downloads a few MB.
 *
 * A place is kept when it is inside `bbox`, its address is in `locality` (if given), any level of its category
 * path matches `categories` (so "restaurant" also takes pizza_restaurant), it is not marked closed, and its
 * confidence is at least `minConfidence`. Chains collapse into one candidate with a `locations` count, like OSM.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CACHE_ROOT, fetchJson } from "../http";
import { norm, uniq } from "../text";
import type { Candidate } from "../types";

export interface OvertureSpec {
  /** [west, south, east, north] in degrees, e.g. Berkeley [-122.33, 37.84, -122.23, 37.91]. */
  bbox: [number, number, number, number];
  /** Keep only places whose first address is in this city (case-insensitive). Recommended: the bbox is a rectangle. */
  locality?: string;
  /** Overture taxonomy names; a place matches when any level of its category path is in this list. */
  categories: string[];
  /** Places whose category path contains any of these are dropped (e.g. "bar" out of a restaurant list). */
  excludeCategories?: string[];
  /** 0–1. Overture's own estimate that the place exists. Default 0.6 (low-confidence rows are often stale). */
  minConfidence?: number;
  /** A release like "2026-11-18.0". Default: the latest, from Overture's release catalog. */
  release?: string;
  /**
   * Keep a place only Overture found (no other source, not already an answer) only if the corpus mentions it at
   * least this often. Overture lists every storefront; one with no mentions is rarely one students would name.
   */
  minMentions?: number;
}

const CATALOG = "https://stac.overturemaps.org/catalog.json";
const BUCKET = "s3://overturemaps-us-west-2/release";
const OVERTURE_CACHE = path.join(CACHE_ROOT, "overture");
const DEFAULT_MIN_CONFIDENCE = 0.6;

/** One place row as the query returns it (names flattened). */
export interface OvertureRow {
  id: string;
  name: string | null;
  common_en?: string | null;
  brand_name?: string | null;
  brand_wikidata?: string | null;
  categories: string[] | null;
  confidence: number | null;
  website?: string | null;
  lon: number;
  lat: number;
}

/** Latest release id from Overture's STAC catalog ("2026-11-18.0"). */
export async function latestRelease(): Promise<string> {
  const cat = await fetchJson<{ latest?: string }>(CATALOG, { ttlDays: 7 });
  if (!cat.latest || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(cat.latest)) throw new Error("Overture catalog has no usable `latest` release");
  return cat.latest;
}

const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;
const sqlList = (xs: string[]) => `[${xs.map(sqlString).join(", ")}]`;

/** Pure: the DuckDB query for a spec. Category matching is on whole taxonomy names, never substrings. */
export function buildOvertureQuery(spec: OvertureSpec, release: string): string {
  const [w, s, e, n] = spec.bbox;
  if (![w, s, e, n].every(Number.isFinite) || w >= e || s >= n) throw new Error("overture bbox must be [west, south, east, north]");
  if (!spec.categories.length) throw new Error("overture source needs at least one category");
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) throw new Error(`bad Overture release "${release}"`);
  const minConf = spec.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  const where = [
    // bbox columns first: DuckDB skips whole files and row groups outside the box.
    `bbox.xmin >= ${w} AND bbox.xmax <= ${e} AND bbox.ymin >= ${s} AND bbox.ymax <= ${n}`,
    `names."primary" IS NOT NULL`,
    `coalesce(operating_status, 'open') NOT IN ('permanently_closed', 'temporarily_closed')`,
    `coalesce(confidence, 0) >= ${minConf}`,
    `len(list_intersect(coalesce(taxonomy.hierarchy, []), ${sqlList(spec.categories)})) > 0`,
    ...(spec.excludeCategories?.length ? [`len(list_intersect(coalesce(taxonomy.hierarchy, []), ${sqlList(spec.excludeCategories)})) = 0`] : []),
    ...(spec.locality ? [`lower(addresses[1].locality) = lower(${sqlString(spec.locality)})`] : []),
  ];
  return `SELECT id, names."primary" AS name, names.common['en'] AS common_en, brand.names."primary" AS brand_name,
  brand.wikidata AS brand_wikidata, taxonomy.hierarchy AS categories, confidence, websites[1] AS website,
  (bbox.xmin + bbox.xmax) / 2 AS lon, (bbox.ymin + bbox.ymax) / 2 AS lat
FROM read_parquet('${BUCKET}/${release}/theme=places/type=place/*', hive_partitioning = 1)
WHERE ${where.join("\n  AND ")}
ORDER BY id`;
}

/** Script runs that aren't Latin letters (CJK, Thai, …), so "ChaHalo 茶话弄" can be called "ChaHalo". */
const NON_LATIN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Cyrillic}\p{Script=Devanagari}]+/gu;

/**
 * Pure: a cleaner display name. Drops a branch suffix (" - Berkeley", " | Berkeley", " (Berkeley)") and
 * non-Latin script when Latin text remains. Returns the name and the original as an alias when they differ.
 */
export function cleanPlaceName(raw: string, locality?: string): { name: string; aliases: string[] } {
  let name = raw.replace(/\s+/g, " ").trim();
  // "RareTea - Formerly TeaOne", "Cafe X (formerly Y)": the old name is an alias, not part of the name.
  const formerly: string[] = [];
  name = name
    .replace(/\s*(?:[-–—|:,]\s*|\(\s*)(?:formerly|previously|fka|f\.k\.a\.)\s+([^()]+?)\s*\)?\s*$/i, (_, old: string) => {
      formerly.push(old.trim());
      return "";
    })
    .trim();
  if (locality) {
    const loc = locality.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    name = name.replace(new RegExp(`\\s*(?:[-–—|:,]\\s*${loc}(?:,? ?CA)?|\\(${loc}\\))\\s*$`, "i"), "").trim();
    // "Cafe Buenos Aires Berkeley": a bare trailing city name, but only when two or more words are left and the city
    // isn't part of the name, so "Sushi Berkeley" and "University of California Berkeley" keep it.
    const bare = name.replace(new RegExp(`\\s+${loc}(?:,? ?CA)?$`, "i"), "");
    const left = bare.split(" ");
    const partOfName = left.some((w) => /^(?:of|in|at)$/i.test(w)) || /^(?:the|and|&)$/i.test(left[left.length - 1]);
    if (bare !== name && left.length >= 2 && !partOfName) name = bare;
  }
  const latinOnly = name.replace(NON_LATIN, " ").replace(/\s+/g, " ").replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, "").trim();
  if (/[A-Za-z]/.test(latinOnly) && latinOnly !== name) name = latinOnly;
  if (!name) name = raw.trim();
  const aliases = [...(norm(name) === norm(raw) ? [] : [raw.trim()]), ...formerly.filter((f) => norm(f) !== norm(name))];
  return { name, aliases };
}

/** Pure: query rows → candidates (chains merged by name, like parseOverpass). */
export function parseOverture(rows: OvertureRow[], locality?: string): Candidate[] {
  const byName = new Map<string, Candidate>();
  for (const row of rows) {
    if (!row.name?.trim()) continue;
    const { name, aliases: fromName } = cleanPlaceName(row.name, locality);
    const key = norm(name);
    if (!key) continue;
    const aliases = uniq([...fromName, row.common_en ?? "", row.brand_name ?? ""].map((a) => a.trim()).filter((a) => a && norm(a) !== key));
    const existing = byName.get(key);
    if (existing) {
      existing.attrs.locations = Number(existing.attrs.locations) + 1;
      existing.attrs.confidence = Math.max(Number(existing.attrs.confidence), row.confidence ?? 0);
      existing.aliases = uniq([...existing.aliases, ...aliases]);
      existing.ids.wikidata ??= row.brand_wikidata ?? undefined;
      continue;
    }
    byName.set(key, {
      name,
      aliases,
      ids: { overture: row.id, ...(row.brand_wikidata ? { wikidata: row.brand_wikidata } : {}) },
      // No tagCount on purpose: the `osm` signal stays an OpenStreetMap measure.
      attrs: { locations: 1, confidence: Math.round((row.confidence ?? 0) * 100) / 100, kind: row.categories?.at(-1) ?? "" },
      sourceUrl: row.website || `https://explore.overturemaps.org/#18/${row.lat.toFixed(5)}/${row.lon.toFixed(5)}`,
    });
  }
  return [...byName.values()];
}

/* DuckDB is loaded only when an Overture spec runs, so the rest of the pipeline (and its tests) never need it. */
type Conn = { runAndReadAll(sql: string): Promise<{ getRowObjectsJson(): unknown[] }>; run(sql: string): Promise<unknown> };
let conn: Promise<Conn> | null = null;
function duckdb(): Promise<Conn> {
  return (conn ??= (async () => {
    const { DuckDBInstance } = await import("@duckdb/node-api");
    const db = await DuckDBInstance.create(":memory:");
    const c = (await db.connect()) as unknown as Conn;
    await c.run("INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2';");
    return c;
  })());
}

/** Overture places for a spec. Results are cached per release + query (a release never changes). */
export async function overture(spec: OvertureSpec): Promise<Candidate[]> {
  const release = spec.release ?? (await latestRelease());
  const sql = buildOvertureQuery(spec, release);
  const file = path.join(OVERTURE_CACHE, `${createHash("sha256").update(sql).digest("hex").slice(0, 24)}.json`);
  let rows: OvertureRow[];
  if (fs.existsSync(file)) {
    rows = JSON.parse(fs.readFileSync(file, "utf8")) as OvertureRow[];
  } else {
    const c = await duckdb();
    rows = (await c.runAndReadAll(sql)).getRowObjectsJson() as unknown as OvertureRow[];
    rows = rows.map((r) => ({ ...r, confidence: r.confidence === null ? null : Number(r.confidence), lon: Number(r.lon), lat: Number(r.lat) }));
    fs.mkdirSync(OVERTURE_CACHE, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(rows));
  }
  return parseOverture(rows, spec.locality);
}

/**
 * Pure: drops candidates that only Overture found and that the corpus mentions fewer than `min` times.
 * `confirmed` holds the normalized names other sources found or that are already answers; those always stay.
 */
export function dropUnmentioned<T extends Candidate & { signals: Partial<Record<string, number>> }>(cands: T[], confirmed: ReadonlySet<string>, min: number): { kept: T[]; dropped: string[] } {
  const kept: T[] = [];
  const dropped: string[] = [];
  for (const c of cands) {
    const known = [c.name, ...c.aliases].some((n) => confirmed.has(norm(n)));
    if (!known && c.ids.overture && (c.signals.mentions ?? 0) < min) dropped.push(c.name);
    else kept.push(c);
  }
  return { kept, dropped };
}
