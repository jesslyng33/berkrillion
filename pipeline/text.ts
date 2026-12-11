/**
 * Text helpers shared by sources, signals and the corpus.
 *
 * `normalizeTokens` mirrors the game's normalizer in src/lib/game/resolver.ts so the pipeline matches
 * answers exactly like the game does. It is copied (not imported) so the pipeline doesn't break when the
 * game's modules move; pipeline/text.test.ts checks the two stay identical.
 */

const TOKEN_CANON: Record<string, string> = {
  ave: "avenue", av: "avenue", st: "street", blvd: "boulevard", rd: "road", dr: "drive", ln: "lane", mt: "mount",
  bldg: "building", theatre: "theater", caffe: "cafe", ctr: "center", centre: "center", jr: "junior",
  doughnuts: "donuts", doughnut: "donut",
};

export function normalizeTokens(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/\bi[\s-]house\b/g, "ihouse")
    .replace(/['’‘`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!cleaned) return [];
  const tokens = cleaned.split(" ").map((t) => TOKEN_CANON[t] ?? t);
  if (tokens.length > 1 && tokens[0] === "the") tokens.shift();
  return tokens;
}

/** The game's normalized form of a name: "The Cheese Board!" → "cheese board". */
export const norm = (s: string): string => normalizeTokens(s).join(" ");

/** Trailing words the game treats as optional when matching ("Stebbins Hall" = "Stebbins"); mirrors resolver.ts. */
const GENERIC_TAIL = new Set([
  "hall", "library", "park", "cafe", "coffee", "restaurant", "bakery", "avenue", "street", "way",
  "path", "books", "bookstore", "music", "records", "theater", "house", "building", "road",
  "boulevard", "station", "company", "kitchen", "taqueria", "pizza", "bar", "pub",
]);

/** Trailing campus qualifiers that don't change which club/org a name means ("X at Berkeley" = "X"). */
const CAMPUS_SUFFIX = /\s(?:at|of|@)\s(?:uc\s)?(?:berkeley|cal)$|\s(?:at|of)\sthe\suniversity\sof\scalifornia(?:\sberkeley)?$/;

/**
 * Keys a name matches by: its normalized form, that form without a generic trailing word, and without a trailing
 * campus qualifier ("180 Degrees Consulting at Berkeley" = "180 Degrees Consulting").
 */
export function matchKeys(s: string): string[] {
  const tokens = normalizeTokens(s.replace(/@/g, " at "));
  if (!tokens.length) return [];
  const full = tokens.join(" ");
  const keys = new Set([full]);
  if (tokens.length > 1 && GENERIC_TAIL.has(tokens[tokens.length - 1])) keys.add(tokens.slice(0, -1).join(" "));
  const bare = full.replace(CAMPUS_SUFFIX, "");
  if (bare && bare !== full) keys.add(bare);
  return [...keys];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: " ", ndash: " ", hellip: " " };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** Paragraph text of an article page: the <p> contents, tags stripped. */
export function articleText(html: string): string {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, " ")));
  return paras.filter((p) => p.trim().length > 30).join("\n");
}

export const uniq = <T>(xs: T[]): T[] => [...new Set(xs)];
