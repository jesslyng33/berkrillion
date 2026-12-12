/**
 * Live Wikidata check: the query that asks which Wikidata items match a prompt's condition, and whether a Wikidata
 * item is really what the player typed. Pure (no network); the requests are in src/lib/live/wikidata.ts.
 *
 * Each prompt's condition is the `where` of its "live" setting in src/data/prompts/upcoming.json: a SPARQL pattern
 * on ?item. The shorthands below keep those short; a `where` may use any of them as $name. Wikidata is CC0.
 */
import { levenshtein, normalizeTokens } from "./resolver";

const UC_BERKELEY = "wd:Q168756";
const BAY_AREA_COUNTIES = ["Q107146", "Q108058", "Q108117", "Q108137", "Q62", "Q108101", "Q110739", "Q108083", "Q108067"]; // Alameda … Sonoma, SF
const BAY_AREA_TEAMS = ["Q157376", "Q337758", "Q308966", "Q504339", "Q131926583", "Q206381", "Q125521245", "Q575370", "Q119010920", "Q65966164", "Q324523"];

export const SHORTHANDS: Readonly<Record<string, string>> = {
  /** A person. */
  human: "?item wdt:P31 wd:Q5 .",
  /** A person who studied at UC Berkeley or one of its schools (Haas, Berkeley Law, …). */
  alum: `?item wdt:P31 wd:Q5 ; wdt:P69/wdt:P361* ${UC_BERKELEY} .`,
  /** A person who worked at UC Berkeley or one of its schools. */
  staff: `?item wdt:P31 wd:Q5 ; wdt:P108/wdt:P361* ${UC_BERKELEY} .`,
  /** Played for any "California Golden Bears …" team. */
  cal_team: `?item wdt:P54 ?calTeam . ?calTeam rdfs:label ?calTeamLabel . FILTER(LANG(?calTeamLabel) = "en" && STRSTARTS(?calTeamLabel, "California Golden Bears"))`,
  /** A city, town or census-designated place (California cities are tagged "city of California", "charter city", …). */
  town: "VALUES ?townType { wd:Q515 wd:Q1093829 wd:Q13218357 wd:Q13218391 wd:Q15127012 wd:Q498162 wd:Q17343829 } ?item wdt:P31 ?townType .",
  /** Binds ?county to each of the nine Bay Area counties: use with "?item wdt:P131* ?county ." */
  bay_county: `VALUES ?county { ${BAY_AREA_COUNTIES.map((q) => `wd:${q}`).join(" ")} }`,
  /** Binds ?team to each Bay Area pro team (Warriors, 49ers, Giants, A's, Sharks, Valkyries, Earthquakes, Bay FC, Roots, Raiders). */
  bay_team: `VALUES ?team { ${BAY_AREA_TEAMS.map((q) => `wd:${q}`).join(" ")} }`,
  /** The Bay Area pro teams themselves, as ?item (for "name a team or athlete"). */
  bay_team_item: `VALUES ?item { ${BAY_AREA_TEAMS.map((q) => `wd:${q}`).join(" ")} }`,
};

/** A `where` with its $shorthands filled in. Throws on an unknown shorthand, so a typo fails the tests. */
export function expandWhere(where: string): string {
  return where.replace(/\$([a-z_]+)/g, (_, name: string) => {
    const s = SHORTHANDS[name];
    if (!s) throw new Error(`unknown Wikidata shorthand $${name}`);
    return s;
  });
}

const QID = /^Q\d+$/;

/** The query that returns which of `ids` match `where`. */
export function wikidataQuery(where: string, ids: readonly string[]): string {
  const safe = ids.filter((id) => QID.test(id));
  if (!safe.length) throw new Error("no Wikidata ids");
  return `SELECT DISTINCT ?item WHERE { VALUES ?item { ${safe.map((id) => `wd:${id}`).join(" ")} } ${expandWhere(where)} }`;
}

const squash = (raw: string): string => normalizeTokens(raw).join("");

/**
 * Whether a Wikidata item is what the player typed: its full name or one of its listed names ("Woz"), spelled the
 * same up to one typo in a long name. A part of a name isn't enough ("Kidd", "San"): too many things share one.
 */
export function labelFits(typed: string, names: readonly string[]): boolean {
  const t = squash(typed);
  if (t.length < 3) return false;
  return names.some((n) => {
    const s = squash(n);
    return !!s && (s === t || (t.length >= 8 && s.length >= 8 && levenshtein(s, t) <= 1));
  });
}
