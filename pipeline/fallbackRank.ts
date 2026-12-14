/**
 * Ranks answers that have no fame signal (no pageviews, OSM tags, ridership or web mentions). Each prompt kind gets a
 * rule that scores how likely a player is to name the answer, from what the answer itself carries: an officer role in
 * its note, a course number, a faculty title in its source URL, which list it came from. Higher score = more commonly
 * named = a more common (cheaper) tier.
 *
 * Only reorders the unranked pool: it takes the tiers that pool already holds and deals them out by score, so every
 * prompt keeps its tier counts and answers with real signals keep their tiers.
 */
import type { AutoTier } from "./tier";

export type FallbackKind =
  | "person-in-org"
  | "club-name"
  | "course"
  | "athlete"
  | "faculty"
  | "minor"
  | "landmark"
  | "neighborhood"
  | "greek-org";

export interface RankableAnswer {
  name: string;
  tier: string;
  note?: string;
  source?: string;
  aliases?: string[];
}

export interface FallbackContext {
  /** Club name (normalised) → how many of its members the person prompts list. */
  rosterSize?: ReadonlyMap<string, number>;
  /** Normalised names of players on a current Cal roster. */
  currentRoster?: ReadonlySet<string>;
  /** Normalised major name → its tier in the major prompt. */
  majorTier?: ReadonlyMap<string, string>;
}

export const norm = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

/** Most common first: the order tiers are dealt to the highest scores. */
export const AUTO_ORDER: readonly AutoTier[] = ["Plankton", "Schooler", "Rare", "Deep Cut"];
const AUTO = new Set<string>(AUTO_ORDER);

const PRESIDENT = /\b(co-?)?(president|founder|ceo|executive director|chief executive)\b/i;
const OFFICER = /\b(vice[- ]president|vp|director|chair|lead|officer|treasurer|secretary|captain|board|exec|manager|head)\b/i;
const PAST_MEMBER = /lost-brothers|history|notable|alumni|pledgeclasses|housing-corporation|advisory/i;

function personInOrg(a: RankableAnswer): number {
  if (PRESIDENT.test(a.note ?? "")) return 3;
  if (OFFICER.test(a.note ?? "")) return 2;
  if (PAST_MEMBER.test(a.source ?? "")) return 0;
  return 1;
}

/** Clubs every Berkeley student has heard of, whether or not we found their member list. */
const FLAGSHIP_CLUBS = new Set(
  ["Engineers Without Borders", "Engineers Without Borders at Berkeley", "Free Ventures", "Codeology", "iGEM at Berkeley", "Cal Hacks", "Hackers at Berkeley", "Blueprint", "Launchpad", "Codebase", "Machine Learning at Berkeley", "Data Science Society", "Mobile Developers of Berkeley", "Innovative Design", "Computer Science Undergraduate Association", "Upsilon Pi Epsilon", "Eta Kappa Nu", "Society of Women Engineers", "Formula Electric at Berkeley", "Space Enterprise at Berkeley", "Space Technologies and Rocketry", "Berkeley Consulting", "The Berkeley Group", "Valley Consulting Group", "180 Degrees Consulting", "DiversaTech", "Voyager Consulting", "Traders at Berkeley", "Berkeley Investment Group", "Alpha Kappa Psi", "Global Medical Brigades", "Berkeley Medical Reserve Corps", "MEDLIFE", "American Medical Student Association"].map(norm),
);

function clubName(a: RankableAnswer, ctx: FallbackContext): number {
  const members = ctx.rosterSize?.get(norm(a.name)) ?? 0;
  return Math.log2(1 + members) + (a.aliases?.length ? 1 : 0) + (FLAGSHIP_CLUBS.has(norm(a.name)) ? 4 : 0);
}

const BIG_DEPTS = new Set(["COMPSCI", "DATA", "ECON", "MATH", "CHEM", "PHYSICS", "STAT", "MCELLBI", "UGBA", "PSYCH", "ENGLISH", "HISTORY", "EECS", "EE", "INTEGBI", "POLSCI", "SOCIOL", "CS"]);
const COURSE = /^([A-Z][A-Z& ]*?)\s+(C?)(\d+)([A-Z]*)$/;

/** Intro lower-division courses are what everyone took; graduate seminars almost nobody names. */
export function courseScore(name: string): number {
  const m = COURSE.exec(name.trim().toUpperCase());
  if (!m) return 2; // a named course ("Physics for Future Presidents"): known by name
  const num = Number(m[3]);
  const level = num < 100 ? (num <= 10 ? 3 : 2) : num < 200 ? 1 : 0;
  return level + (BIG_DEPTS.has(m[1].replace(/\s+/g, "")) ? 1 : 0);
}

const MEDAL = /\b(gold|silver|bronze|medal|olympic champion|world record|all-american|nba|wnba|mvp)\b/i;

function athlete(a: RankableAnswer, ctx: FallbackContext): number {
  if (ctx.currentRoster?.has(norm(a.name))) return 4;
  if (MEDAL.test(a.note ?? "")) return 2;
  if (a.note) return 1.5; // someone wrote down why they matter
  return /wikidata\.org/.test(a.source ?? "") ? 0 : 1;
}

/** Undergrads know the people who teach the big required courses: lecturers and professors before junior faculty. */
export function facultyScore(source = ""): number {
  if (/lecturer|continuing-professional|teaching/i.test(source)) return 2.5;
  if (/emerit/i.test(source)) return 0.5;
  if (/assistant/i.test(source)) return 1;
  if (/associate/i.test(source)) return 1.5;
  if (/standing-faculty|professor/i.test(source)) return 2;
  return 1;
}

const MAJOR_SCORE: Record<string, number> = { Plankton: 3, Schooler: 2, Rare: 1, "Deep Cut": 0.5 };
/** The minors students actually declare. */
const POPULAR_MINORS = new Set(
  ["Computer Science", "Data Science", "Economics", "Business Administration", "Cognitive Science", "Public Policy", "Global Poverty and Practice", "Statistics", "Mathematics", "Psychology", "Music", "Education", "Journalism", "Sustainable Business and Policy", "Art Practice", "Creative Writing", "Philosophy", "Political Economy", "Legal Studies", "Chemistry"].map(norm),
);

function minor(a: RankableAnswer, ctx: FallbackContext): number {
  return (MAJOR_SCORE[ctx.majorTier?.get(norm(a.name)) ?? ""] ?? 0) + (POPULAR_MINORS.has(norm(a.name)) ? 3 : 0);
}

function landmark(a: RankableAnswer): number {
  const src = a.source ?? "";
  if (/List_of_Berkeley_landmarks/i.test(src)) return 0; // city historic designations: obscure houses and shops
  if (/berkeley\.edu/i.test(src)) return 2;
  return 1;
}

/** Everyone at Berkeley says these; the rest are hills neighbourhoods, side streets and bus numbers. */
const EVERYONE_KNOWS_PLACES = new Set(
  ["Southside", "Northside", "Downtown Berkeley", "Downtown", "Telegraph Avenue", "Telegraph", "Shattuck Avenue", "Shattuck", "Bancroft Way", "Bancroft", "Durant Avenue", "Durant", "Channing Way", "Channing", "Haste Street", "Dwight Way", "College Avenue", "Piedmont Avenue", "Euclid Avenue", "Hearst Avenue", "University Avenue", "Elmwood", "Gourmet Ghetto", "North Shattuck", "Fourth Street", "BART", "Downtown Berkeley BART", "AC Transit", "Bear Transit", "Bus", "Bike", "Scooter", "Lime", "Walking", "Uber", "Lyft", "Clark Kerr", "Sproul Plaza", "Frat Row", "Piedmont", "Unit 1", "Unit 2", "Unit 3"].map(norm),
);
const KNOWN_PLACES = new Set(
  ["Oxford Street", "Fulton Street", "Ellsworth Street", "Bowditch Street", "Hillegass Avenue", "Warring Street", "Prospect Street", "Le Conte Avenue", "Ridge Road", "Euclid", "Berkeley Hills", "Thousand Oaks", "Claremont", "Lorin", "West Berkeley", "Ohlone Greenway", "San Pablo Avenue", "Ashby Avenue", "Ashby BART", "North Berkeley BART", "E-bike", "Bird", "Car", "Skateboard"].map(norm),
);

function neighborhood(a: RankableAnswer): number {
  const n = norm(a.name);
  if (EVERYONE_KNOWS_PLACES.has(n)) return 3;
  if (KNOWN_PLACES.has(n)) return 2;
  if (/\b\d+[a-z]?\b.*\bbus\b|^\d+[a-z]? ?bus$|\bline\b/i.test(a.name)) return 0.5; // bus route numbers
  return 1;
}

/** The Greek orgs Berkeley students actually talk about: big professional frats and the famous honor societies. */
const EVERYONE_KNOWS_GREEK = new Set(["Alpha Kappa Psi", "Theta Tau", "Alpha Chi Sigma", "Phi Delta Epsilon", "Tau Beta Pi", "Phi Beta Kappa", "Eta Kappa Nu", "Kappa Alpha Pi", "Beta Alpha Psi", "Alpha Phi Omega", "Delta Sigma Pi"].map(norm));
const KNOWN_GREEK = new Set(["Phi Beta Lambda", "Alpha Epsilon Zeta", "Phi Chi", "Sigma Eta Pi", "Delta Epsilon Mu", "Phi Gamma Nu", "Order of the Golden Bear", "Mortar Board", "Upsilon Pi Epsilon", "Pi Tau Sigma", "Kappa Gamma Delta", "Lambda Phi Epsilon", "Alpha Phi Alpha", "Alpha Kappa Alpha", "Delta Sigma Theta"].map(norm));

function greekOrg(a: RankableAnswer): number {
  const n = norm(a.name);
  return EVERYONE_KNOWS_GREEK.has(n) ? 3 : KNOWN_GREEK.has(n) ? 2 : 1;
}

export function fallbackScore(kind: FallbackKind, a: RankableAnswer, ctx: FallbackContext = {}): number {
  switch (kind) {
    case "person-in-org":
      return personInOrg(a);
    case "club-name":
      return clubName(a, ctx);
    case "course":
      return courseScore(a.name);
    case "athlete":
      return athlete(a, ctx);
    case "faculty":
      return facultyScore(a.source);
    case "minor":
      return minor(a, ctx);
    case "landmark":
      return landmark(a);
    case "neighborhood":
      return neighborhood(a);
    case "greek-org":
      return greekOrg(a);
  }
}

/** Deterministic tie-break, so a rerun gives the same tiers. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Pure: new tiers for the pool, dealing the pool's own tiers (most common first) to the highest scores first.
 * Returns the new tier for each pool item, in pool order. Pool items must all hold an auto tier.
 */
export function dealTiers(pool: readonly RankableAnswer[], score: (a: RankableAnswer) => number, seed: string): AutoTier[] {
  if (pool.some((a) => !AUTO.has(a.tier))) throw new Error("dealTiers: pool holds a non-automatic tier");
  const tiers = [...pool.map((a) => a.tier as AutoTier)].sort((x, y) => AUTO_ORDER.indexOf(x) - AUTO_ORDER.indexOf(y));
  const order = pool
    .map((a, i) => ({ i, s: score(a), h: hash(`${seed}:${a.name}`) }))
    .sort((x, y) => y.s - x.s || x.h - y.h);
  const out: AutoTier[] = new Array(pool.length);
  order.forEach(({ i }, k) => {
    out[i] = tiers[k];
  });
  return out;
}

/** Which rule a prompt uses; null = leave it alone (its unranked pool is small or has no usable clue). */
export function kindFor(promptId: string): FallbackKind | null {
  if (/^(clubs|greek)-person-/.test(promptId)) return "person-in-org";
  if (/^clubs-berkeley-.*club$/.test(promptId)) return "club-name";
  if (/^academic-berkeley-(cs-)?class$/.test(promptId)) return "course";
  if (/^people-(cal-basketball-player|cal-olympian|cal-football-player|berkeley-cal-athlete)$/.test(promptId)) return "athlete";
  // Only Haas profiles carry a faculty title in their URL; the general and CS professor lists don't, and their
  // unranked entries include famous names (Janet Yellen, Ion Stoica) that only lack a pageview count.
  if (promptId === "academic-berkeley-haas-professor") return "faculty";
  if (promptId === "academic-berkeley-minor") return "minor";
  if (promptId === "location-berkeley-landmark") return "landmark";
  if (promptId === "location-berkeley-neighborhood-street-or-way-around") return "neighborhood";
  if (promptId === "greek-berkeley-professional-cultural-or-honor-greek-org") return "greek-org";
  return null;
}
