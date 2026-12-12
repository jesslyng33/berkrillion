/**
 * Live Wikidata check for people prompts ("Name a Berkeley founder"): which prompts take it, the Berkeley link each
 * asks for, and whether a Wikidata person is really who the player typed. Pure (no network); the requests are in
 * src/lib/live/wikidata.ts.
 *
 * Wikidata is CC0, so nothing here has storage limits. Ids: UC Berkeley Q168756, Haas School of Business Q3125258.
 */
import { levenshtein, normalizeTokens } from "./resolver";

const HUMAN = "?item wdt:P31 wd:Q5 .";
/** Studied at UC Berkeley or one of its schools (Haas, Berkeley Law, …). */
const ALUM = `${HUMAN} ?item wdt:P69/wdt:P361* wd:Q168756 .`;
/** Worked at UC Berkeley or one of its schools. */
const STAFF = `${HUMAN} ?item wdt:P108/wdt:P361* wd:Q168756 .`;
/** Played for any "California Golden Bears …" team. */
const CAL_TEAM = `?item wdt:P54 ?team . ?team rdfs:label ?teamLabel . FILTER(LANG(?teamLabel) = "en" && STRSTARTS(?teamLabel, "California Golden Bears"))`;

/**
 * People prompts that take the live check, as a SPARQL pattern a matching ?item must satisfy. Looser than the
 * pipeline's list queries on purpose (no fame cut-off): the list has the well-known people, this catches the rest.
 */
export const PEOPLE_PROMPTS: Readonly<Record<string, string>> = {
  "people-famous-berkeley-alum": ALUM,
  "people-berkeley-founder": `${ALUM} ?org wdt:P112 ?item .`,
  "people-berkeley-cal-athlete": `{ ${CAL_TEAM} } UNION { ${ALUM} ?item wdt:P106/wdt:P279* wd:Q2066131 . }`,
  "people-cal-football-player": "?item wdt:P54 wd:Q3650742 .",
  "people-cal-basketball-player": "VALUES ?calTeam { wd:Q5020508 wd:Q5020513 } ?item wdt:P54 ?calTeam .",
  "people-cal-olympian": `{ ${CAL_TEAM} } UNION { ?item wdt:P69/wdt:P361* wd:Q168756 . } ?item wdt:P1344 ?games . ?games wdt:P31 wd:Q18536594 .`,
  "academic-berkeley-professor": STAFF,
  // Computer scientists, or people whose field is computer science (or a branch of it).
  "academic-berkeley-cs-professor": `${STAFF} { ?item wdt:P106/wdt:P279* wd:Q82594 } UNION { ?item wdt:P101/wdt:P279* wd:Q21198 }`,
  // Wikidata often lists "UC Berkeley" rather than Haas as the employer, so Berkeley economists count too.
  "academic-berkeley-haas-professor": `${HUMAN} { ?item wdt:P108 wd:Q3125258 } UNION { ?item wdt:P108/wdt:P361* wd:Q168756 . { ?item wdt:P106/wdt:P279* wd:Q188094 } UNION { ?item wdt:P101/wdt:P279* wd:Q8134 } }`,
};

export const isPeoplePrompt = (promptId: string): boolean => Object.hasOwn(PEOPLE_PROMPTS, promptId);

const QID = /^Q\d+$/;

/** The query that returns which of `ids` have the prompt's Berkeley link. */
export function peopleQuery(promptId: string, ids: readonly string[]): string {
  const pattern = PEOPLE_PROMPTS[promptId];
  if (!pattern) throw new Error(`not a people prompt: ${promptId}`);
  const safe = ids.filter((id) => QID.test(id));
  if (!safe.length) throw new Error("no Wikidata ids");
  return `SELECT DISTINCT ?item WHERE { VALUES ?item { ${safe.map((id) => `wd:${id}`).join(" ")} } ${pattern} }`;
}

const squash = (raw: string): string => normalizeTokens(raw).join("");

/**
 * Whether a Wikidata person is who the player typed: their full name or one of their listed names ("Woz"), spelled
 * the same up to one typo in a long name. A last name alone isn't enough ("Kidd"): too many people share one.
 */
export function personFits(typed: string, names: readonly string[]): boolean {
  const t = squash(typed);
  if (t.length < 3) return false;
  return names.some((n) => {
    const s = squash(n);
    return !!s && (s === t || (t.length >= 8 && s.length >= 8 && levenshtein(s, t) <= 1));
  });
}
