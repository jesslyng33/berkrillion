/**
 * Alias rules: the other ways players type an answer, derived from its name.
 *
 * Each rule only proposes an alias the matcher can't already reach on its own (src/lib/game/resolver.ts
 * already ignores case, punctuation, accents, spacing, a leading "the/uc/cal/berkeley" and one generic
 * tail word like "hall"). A proposal is dropped if it would also fit another answer to the same prompt.
 *
 *   initials     Phi Kappa Sigma → pks · Berkeley Women in Business → bwb (Greek letters, and clubs of 3+ words)
 *   org suffix   Berkeley Consulting Club → berkeley consulting · Blockchain at Berkeley → blockchain
 *   brackets     San Francisco International Airport (SFO) → sfo, san francisco international airport
 *                (bracket text is used only if it's an acronym or "formerly …"; "(Oakland)" is a qualifier)
 *   slash        Civic Center/UN Plaza → civic center, un plaza
 *   abbreviation Mount Tamalpais ↔ mt tamalpais · Telegraph Avenue ↔ telegraph ave
 *   people       Emily Mae Gepilano → emily gepilano, gepilano (last name, only if no one else has it)
 *   club key     Nova Consulting → nova, Phoenix Consulting Group → phoenix (its first distinctive word)
 *
 * Rules can't know real-world nicknames (VLSB, GGP, "pike", "beast mode"): add those by hand, see CLAUDE.md.
 * Run `npm run aliases` to apply the rules to every answer file; tests fail while any are missing.
 */
import { normalizeTokens, phraseKeys } from "@/lib/game/resolver";

export interface AliasSource {
  name: string;
  aliases?: string[];
}

const GREEK_LETTERS = new Set(
  "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega".split(" "),
);
const MINOR_WORDS = new Set(["of", "the", "and", "at", "for", "in", "on", "a", "an", "to", "with"]);
const ORG_SUFFIX = new Set(["club", "team", "society", "association", "organization", "org", "group", "collective", "chapter", "inc", "llc", "fraternity", "sorority"]);
const NAME_TITLES = new Set(["dr", "prof", "professor", "mr", "mrs", "ms", "sir"]);
const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
const SURNAME_PARTICLES = new Set(["de", "da", "del", "della", "der", "van", "von", "la", "le", "di", "du", "dos", "das", "st", "bin", "al", "ter", "ten"]);
const SWAPS: Record<string, string> = {
  street: "st",
  avenue: "ave",
  ave: "avenue",
  boulevard: "blvd",
  blvd: "boulevard",
  mount: "mt",
  mt: "mount",
  fort: "ft",
  ft: "fort",
  saint: "st",
};
/** Initialisms that are everyday words: typing them should never count as an answer. */
const STOP_KEYS = new Set("a am an as at be by do go he hi if in is it me my no of oh ok on or so to up us we ad".split(" "));
const LEADING_NOISE = new Set(["the", "uc", "cal", "berkeley", "ucb"]);

const keyOf = (phrase: string): string => normalizeTokens(phrase).join("");
const words = (name: string): string[] => normalizeTokens(name);

/** Prompts whose answers are people's names. */
export function isPersonPrompt(promptId: string): boolean {
  return (
    /-person-in-/.test(promptId) ||
    /professor$/.test(promptId) ||
    promptId === "bayarea-bay-area-athlete" ||
    (promptId.startsWith("people-") && !/content-creator|microinfluencer|greek-theatre-artist/.test(promptId))
  );
}

/** The name without a trailing "(…)". */
const baseName = (name: string): string => name.replace(/\s*\([^)]*\)\s*$/, "");

/** Initials only where players really use them: Greek letters, and clubs named in 3+ words. */
function initials(name: string, category: string): string[] {
  const significant = words(baseName(name)).filter((w) => !MINOR_WORDS.has(w));
  if (significant.some((w) => /\d/.test(w))) return [];
  const allGreek = significant.length >= 2 && significant.every((w) => GREEK_LETTERS.has(w));
  const ok = allGreek || (category === "clubs" && significant.length >= 3 && significant.length <= 6);
  return ok ? [significant.map((w) => w[0]).join("")] : [];
}

/** A shortened name must still end on a real word and say more than "berkeley". */
function meaningful(w: string[]): boolean {
  if (!w.length || MINOR_WORDS.has(w[w.length - 1])) return false;
  return w.some((t) => !LEADING_NOISE.has(t));
}

/** Drops a trailing "at Berkeley" anywhere, and org words ("Club", "Society", …) for clubs and Greek life. */
function withoutOrgSuffix(name: string, category: string): string[] {
  let w = words(name);
  const atIdx = w.lastIndexOf("at");
  if (atIdx > 0 && w.slice(atIdx + 1).every((t) => LEADING_NOISE.has(t))) w = w.slice(0, atIdx);
  const isOrg = category === "clubs" || category === "greek";
  while (w.length > 1 && (isOrg ? ORG_SUFFIX.has(w[w.length - 1]) : w[w.length - 1] === "club")) w = w.slice(0, -1);
  return meaningful(w) && w.join(" ") !== words(name).join(" ") ? [w.join(" ")] : [];
}

const DIRECTIONS = new Set(["north", "south", "east", "west", "northeast", "northwest", "southeast", "southwest", "upper", "lower"]);

/** A slash part that is a name on its own: "UN Plaza", "RSF", "Berryessa" — not "South" or "football". */
function isStandaloneName(part: string): boolean {
  const w = words(part);
  if (!/^[A-Z0-9]/.test(part) || !w.length) return false;
  if (w.length > 1) return true;
  return /^[A-Z0-9]{2,6}$/.test(part) || (w[0].length >= 6 && !DIRECTIONS.has(w[0]));
}

function bracketAndSlashParts(name: string): string[] {
  const out: string[] = [];
  const bracket = name.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (bracket) {
    out.push(bracket[1]);
    const inner = bracket[2].replace(/^(formerly|aka|a\.k\.a\.|also)\s+/i, "");
    if (inner !== bracket[2] || /^[A-Z0-9&.\-]{2,8}$/.test(inner)) out.push(inner);
  }
  // Only true alternative names: "Civic Center/UN Plaza", not "football/basketball tickets".
  const parts = baseName(name).split("/").map((s) => s.trim());
  if (parts.length > 1 && parts.every(isStandaloneName)) out.push(...parts);
  return out;
}

function abbreviationSwap(name: string): string[] {
  const w = words(name);
  if (!w.some((t) => SWAPS[t] || t === "st")) return [];
  const swapped = w.map((t, i) => (t === "st" ? (i === 0 ? "saint" : "street") : (SWAPS[t] ?? t)));
  return [swapped.join(" ")];
}

/** The surname, keeping particles: "Arianne de Guzman" → "de guzman". */
function surnameOf(nameWords: string[]): string {
  let i = nameWords.length - 1;
  while (i > 1 && SURNAME_PARTICLES.has(nameWords[i - 1])) i--;
  return nameWords.slice(i).join(" ");
}

function personNameParts(name: string): string[] {
  if (/\d/.test(name)) return [];
  let w = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,"“”]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  while (w.length > 2 && NAME_TITLES.has(w[0])) w = w.slice(1);
  while (w.length > 2 && NAME_SUFFIXES.has(w[w.length - 1])) w = w.slice(0, -1);
  if (w.length < 2 || w.length > 5 || w.some((t) => ORG_SUFFIX.has(t))) return [];
  const surname = surnameOf(w);
  const out = [surname];
  const firstLast = `${w[0]} ${surname}`;
  if (w[0].length > 1 && firstLast !== w.join(" ")) out.push(firstLast);
  return out;
}

const SUBJECT_TAIL = new Set(["studies", "engineering", "science", "sciences", "language", "languages", "literatures", "literature", "major", "minor"]);

/** Majors and minors as players say them: Nuclear Engineering → nuclear, Celtic Studies → celtic. */
function subjectShortForms(name: string, promptId: string): string[] {
  if (!/^academic-berkeley-(major|minor)$/.test(promptId) || name.includes("/")) return [];
  const out: string[] = [];
  let w = words(baseName(name)).map((t) => (t === "&" ? "and" : t));
  while (w.length > 1 && (SUBJECT_TAIL.has(w[w.length - 1]) || MINOR_WORDS.has(w[w.length - 1]))) {
    const cutScience = /^science/.test(w[w.length - 1]);
    w = w.slice(0, -1);
    // "Computer Science" → "computer" and "Gender and Women's" are not what anyone types.
    const ok = meaningful(w) && !w.includes("and") && !(cutScience && w.length < 2);
    if (ok) out.push(w.join(" "));
  }
  return out;
}

const PLACE_TAIL = new Set([
  "pizzeria", "grill", "deli", "diner", "creamery", "eatery", "bistro", "cantina", "tavern", "brewery", "brewing",
  "shop", "market", "center", "centre", "plaza", "garden", "gardens", "museum", "co", "tea", "teahouse", "lounge",
  "cafeteria", "noodle", "noodles", "ramen", "sushi", "boba", "cafe", "coffee", "bakery", "kitchen", "restaurant",
]);

/** Words that leave a place name hanging once its tail is gone: "Halal Food", "Student", "Gift". */
const WEAK_END = new Set(["food", "gift", "super", "student", "town", "shopping", "print", "community", "recreation", "fitness", "art", "arts", "and", "e"]);

/** Places without the kind-of-business word: Sliver Pizzeria → sliver, Fort Mason Center → fort mason. */
function placeShortForms(name: string, promptId: string): string[] {
  const category = promptId.split("-")[0];
  if (!["food", "location", "bayarea"].includes(category)) return [];
  const raw = baseName(name).split(/\s+/);
  let w = words(baseName(name));
  let cut = false;
  while (w.length > 1 && (PLACE_TAIL.has(w[w.length - 1]) || MINOR_WORDS.has(w[w.length - 1]))) {
    w = w.slice(0, -1);
    cut = true;
  }
  if (!cut || !meaningful(w) || WEAK_END.has(w[w.length - 1])) return [];
  // One word left must be a name, not an everyday word: keep "ike's"/"sliver"-style names via hand picks.
  if (w.length === 1 && !/['’]/.test(raw[0])) return [];
  return [w.join(" ")];
}

/** Business-style name endings: "<Key> Consulting Group", "<Key> Capital", "<Key> Ventures". */
const BRAND_TAIL = new Set(["consulting", "consultants", "consultancy", "group", "capital", "ventures", "partners", "advisors", "labs", "lab", "strategy", "collective", "fund", "investments"]);

/** Key words that only describe the field ("Venture Capital at Berkeley", "Healthcare Consulting Group"). */
const DESCRIPTIVE_KEY = new Set([
  "venture", "ventures", "free", "healthcare", "health", "political", "social", "impact", "global", "international",
  "business", "tech", "technology", "data", "financial", "finance", "investment", "management", "strategy", "public",
  "private", "student", "students", "undergraduate", "women", "energy", "environmental", "sustainable", "real", "legal",
  "marketing", "product", "design", "sports", "creative", "digital", "medical", "biotech", "education", "nonprofit",
]);

/**
 * Brand-style clubs go by their key word: Nova Consulting → nova, Phoenix Consulting Group → phoenix,
 * Piedmont Consulting Group → piedmont. Only names shaped "<key> <business word>…" (optionally "at Berkeley");
 * a descriptive name's first word isn't what anyone calls it ("Product Space" → space, "East Asian Union" → east).
 */
function clubKeyWord(name: string, category: string): string[] {
  if (category !== "clubs") return [];
  let w = words(baseName(name));
  while (w.length && LEADING_NOISE.has(w[0])) w = w.slice(1);
  const at = w.findIndex((t, i) => i > 0 && (t === "at" || t === "of") && w.slice(i + 1).every((x) => LEADING_NOISE.has(x)));
  if (at > 0) w = w.slice(0, at);
  if (w.length < 2 || !w.slice(1).every((t) => BRAND_TAIL.has(t))) return [];
  const key = w[0];
  return key.length < 3 || /\d/.test(key) || BRAND_TAIL.has(key) || DESCRIPTIVE_KEY.has(key) ? [] : [key];
}

/** Raw proposals for one answer, before any filtering. */
export function proposeAliases(name: string, promptId: string): string[] {
  const category = promptId.split("-")[0];
  const out = [
    ...(isPersonPrompt(promptId) ? [] : initials(name, category)),
    ...withoutOrgSuffix(name, category),
    ...(isPersonPrompt(promptId) ? [] : clubKeyWord(name, category)),
    ...bracketAndSlashParts(name),
    ...abbreviationSwap(name),
    ...subjectShortForms(name, promptId),
    ...placeShortForms(name, promptId),
    ...(isPersonPrompt(promptId) ? personNameParts(name) : []),
  ];
  return [...new Set(out.map((a) => a.trim().toLowerCase()).filter(Boolean))];
}

/** Minimum spaceless length: initialisms may be short, anything else must say something. */
const longEnough = (alias: string, key: string): boolean => (/\s/.test(alias) || key.length >= 4 ? key.length >= 3 : key.length >= 2);

/**
 * The aliases to add to each answer of one prompt (same order as `answers`).
 * `extra` adds hand-picked proposals per answer index, filtered by the same safety checks.
 */
export function aliasAdditions(promptId: string, answers: readonly AliasSource[], extra: ReadonlyMap<number, readonly string[]> = new Map()): string[][] {
  const owned = answers.map((a) => new Set([a.name, ...(a.aliases ?? [])].flatMap(phraseKeys)));
  const ownerCount = new Map<string, number>();
  for (const keys of owned) for (const k of keys) ownerCount.set(k, (ownerCount.get(k) ?? 0) + 1);

  const proposals = answers.map((a, i) => [...proposeAliases(a.name, promptId), ...(extra.get(i) ?? []).map((s) => s.trim())]);
  const proposedBy = new Map<string, Set<number>>();
  proposals.forEach((list, i) => list.forEach((p) => proposedBy.set(keyOf(p), (proposedBy.get(keyOf(p)) ?? new Set()).add(i))));

  return proposals.map((list, i) => {
    const seen = new Set<string>();
    return list.filter((alias) => {
      const key = keyOf(alias);
      const ok =
        key !== "" &&
        !seen.has(key) &&
        longEnough(alias, key) &&
        !STOP_KEYS.has(key) &&
        !owned[i].has(key) && // already reachable
        !ownerCount.has(key) && // would also fit another answer
        (proposedBy.get(key)?.size ?? 0) === 1;
      if (ok) seen.add(key);
      return ok;
    });
  });
}
