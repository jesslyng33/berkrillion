/**
 * Course subjects: the names students type for a department ("computer science", "cs", "compsci") all mean one
 * catalog code. Applied only right before a course number ("computer science 61a", "cs61a"), to both the answer
 * list and the guess, so every way of naming a class's department reaches the same key. Words that aren't followed
 * by a course number are left alone, so this never touches anything but course codes.
 */

/** Typed subject name (after normalizeTokens: lowercase, "&" → "and", apostrophes dropped) → catalog code. */
const SUBJECTS: Record<string, string> = {
  // Computing, data, statistics
  cs: "compsci", "computer science": "compsci", "comp sci": "compsci",
  ee: "eleng", "el eng": "eleng", "electrical engineering": "eleng",
  "data science": "data",
  stats: "stat", statistics: "stat",
  information: "info",
  // Math and sciences
  mathematics: "math",
  chemistry: "chem",
  phys: "physics",
  astro: "astron", astronomy: "astron",
  bio: "biology",
  mcb: "mcellbi", "molecular and cell biology": "mcellbi",
  ib: "integbi", "integrative biology": "integbi",
  "plant and microbial biology": "plantbi", pmb: "plantbi",
  neuroscience: "neu",
  "computational biology": "cmpbio",
  "earth and planetary science": "eps",
  "environmental science": "espm", "molecular environmental biology": "espm",
  nst: "nusctx", nutrition: "nusctx", "nutritional science": "nusctx", "nutritional sciences": "nusctx",
  // Engineering
  ieor: "indeng", "ind eng": "indeng", "industrial engineering": "indeng",
  me: "meceng", "mec eng": "meceng", "mech e": "meceng", "mechanical engineering": "meceng",
  ce: "civeng", "civ eng": "civeng", "civil engineering": "civeng",
  bioe: "bioeng", "bio eng": "bioeng", bioengineering: "bioeng",
  cbe: "chmeng", "chem e": "chmeng", "chem eng": "chmeng", "chemical engineering": "chmeng",
  mse: "matsci", "mat sci": "matsci", "materials science": "matsci",
  ne: "nuceng", nuclear: "nuceng", "nuclear engineering": "nuceng",
  engineering: "engin",
  "aerospace engineering": "aeroeng",
  "design innovation": "desinv", "des inv": "desinv",
  // Social sciences and business
  econ: "econ", economics: "econ",
  eep: "envecon", "environmental economics and policy": "envecon",
  psychology: "psych",
  soc: "sociol", sociology: "sociol",
  "political science": "polsci", "poli sci": "polsci", "pol sci": "polsci",
  anthropology: "anthro",
  "cognitive science": "cogsci", "cog sci": "cogsci",
  "legal studies": "legalst",
  "public policy": "pubpol", gspp: "pubpol",
  "public health": "pbhlth", ph: "pbhlth",
  "social welfare": "socwel",
  education: "educ", edu: "educ",
  demography: "demog",
  geography: "geog",
  linguistics: "linguis", ling: "linguis",
  "global studies": "global",
  "development studies": "devstd",
  "peace and conflict studies": "pacs",
  haas: "ugba", "business administration": "ugba",
  journalism: "journ",
  // Humanities and arts
  philosophy: "philos", phil: "philos", philo: "philos",
  rhetoric: "rhetor", rhet: "rhetor",
  "college writing": "colwrit",
  history: "history", hist: "history",
  "art history": "histart", "history of art": "histart", "hist art": "histart",
  "art practice": "art",
  "film and media": "film",
  "media studies": "mediast",
  tdps: "theater",
  "comparative literature": "comlit", "comp lit": "comlit",
  classics: "classic",
  "religious studies": "religst",
  "near eastern studies": "melc", "middle eastern languages and cultures": "melc",
  "creative writing": "crwrit",
  // Ethnic, area and gender studies
  "ethnic studies": "ethstd",
  "african american studies": "africam", "af am": "africam", afam: "africam",
  "asian american studies": "asamst", "asian american and asian diaspora studies": "asamst",
  "american studies": "amerstd",
  "chicano studies": "chicano", "chicanx latinx studies": "chicano",
  "native american studies": "natamst",
  "gender and womens studies": "gws",
  // Design and planning
  architecture: "arch",
  "city planning": "cyplan", "city and regional planning": "cyplan",
  "landscape architecture": "ldarch",
  "environmental design": "envdes", "env des": "envdes",
  "energy and resources": "eneres", "energy and resources group": "eneres", erg: "eneres", eres: "eneres",
  // L&S, interdisciplinary, other
  "l and s": "ls", "letters and science": "ls",
  "interdisciplinary studies": "isf",
  "physical education": "physed", pe: "physed",
  "military science": "milsci",
  "naval science": "navsci",
  "natural resources": "natres",
  // Languages
  japanese: "japan",
  vietnamese: "vietnms",
  portuguese: "portug",
  filipino: "filipn",
  tagalog: "tagalg",
  sanskrit: "sanskr",
  "hindi urdu": "hinurd",
};

/** Longest subject name, in words, so "asian american studies" wins over "american studies". */
const MAX_WORDS = Math.max(...Object.keys(SUBJECTS).map((s) => s.split(" ").length));

/** A course number token: 61a, c100, r1a, h195, n10, 100ac. */
const COURSE_NUMBER = /^[a-z]?\d+[a-z]{0,3}$/;
/** A subject glued to its number: cs61a, mcb32, ieor142. */
const GLUED = /^([a-z]{2,})(\d+[a-z]{0,3})$/;

/** Rewrites every subject name that directly precedes a course number to its catalog code. Never mutates input. */
export function canonicalCourseSubjects(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (const token of tokens) {
    const glued = GLUED.exec(token);
    if (glued && SUBJECTS[glued[1]]) {
      out.push(SUBJECTS[glued[1]], glued[2]);
      continue;
    }
    if (COURSE_NUMBER.test(token)) {
      for (let n = Math.min(MAX_WORDS, out.length); n >= 1; n--) {
        const code = SUBJECTS[out.slice(out.length - n).join(" ")];
        if (code) {
          out.splice(out.length - n, n, code);
          break;
        }
      }
    }
    out.push(token);
  }
  return out;
}
