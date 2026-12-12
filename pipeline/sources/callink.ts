/**
 * CalLink (callink.berkeley.edu), Berkeley's official directory of registered student organizations.
 *
 * CalLink's directory needs a CalNet login and its robots.txt disallows /api/, so the pipeline never fetches it.
 * Instead it reads a saved export, `pipeline/data/callink-orgs.tsv` (columns Name, Categories, URL, Summary; one row
 * per org), copied by hand from the logged-in directory. Re-export it to refresh. Org names only, never officers.
 *
 * Spec options:
 * - include: keep orgs with at least one category containing one of these strings (case-insensitive)
 * - exclude: drop orgs with any category containing one of these strings
 * - keywords: a regex (case-insensitive) that must match the org's name or summary
 * - nameOnly: match `keywords` against the name only (summaries mention lots of things, e.g. "mental health")
 * Every spec skips CalLink's own test groups and notices, and orgs that are only government offices or departments.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeEntities, norm, uniq } from "../text";
import type { Candidate } from "../types";

export interface CallinkSpec {
  include?: string[];
  exclude?: string[];
  keywords?: string;
  nameOnly?: boolean;
  /** Path to the export, relative to the repo root. */
  file?: string;
}

export const DEFAULT_CALLINK_FILE = "pipeline/data/callink-orgs.tsv";

export interface CallinkOrg {
  name: string;
  categories: string[];
  url: string;
  summary: string;
}

/** Categories that mark an office or department, not a student club. An org with only these is skipped. */
const ADMIN_CATEGORIES = [
  "government offices",
  "government projects",
  "government programs",
  "campus departments",
  "admin",
  "coalition / commission",
];
/** CalLink's own placeholder rows. */
const NOT_AN_ORG =
  /^\*|^campus dept\b|^asuc office\b|callink feature|training demonstration|dummy group|test group|test organization|temporary signatory|fraternity & sorority life|super cool fraternity|\bclass of \d{4}\b/i;
/** Labels about funding, storage or membership policy, not what kind of org it is. */
const NON_TYPE_CATEGORY = /^(asuc sponsored|absa|blue heart|undergraduate organizations$|graduate student organizations$)/i;

/** Pure: parse the tab-separated export. */
export function parseCallinkTsv(tsv: string): CallinkOrg[] {
  const [header, ...lines] = tsv.split(/\r?\n/);
  const cols = header.split("\t").map((c) => c.trim().toLowerCase());
  const at = (cells: string[], col: string) => (cells[cols.indexOf(col)] ?? "").trim();
  return lines
    .filter((l) => l.trim())
    .map((l) => {
      const cells = l.split("\t");
      return {
        name: decodeEntities(at(cells, "name")),
        categories: at(cells, "categories")
          .split(";")
          .map((c) => c.trim())
          .filter(Boolean),
        url: at(cells, "url"),
        summary: decodeEntities(at(cells, "summary")),
      };
    })
    .filter((o) => o.name);
}

/**
 * Pure: a CalLink display name → the answer name plus the other ways it's written.
 * "Gamma Phi Beta (Gamma Phi)" → "Gamma Phi Beta" + "Gamma Phi";
 * "Lambda Theta Phi, Latin Fraternity, Inc." → "Lambda Theta Phi Latin Fraternity" + "Lambda Theta Phi";
 * "Amnesty International at Berkeley (formerly known as Amnesty International)" → name + the former name;
 * "ASUC - Open Computing Facility" → "Open Computing Facility" + the original.
 */
export function cleanOrgName(raw: string): { name: string; aliases: string[] } {
  const aliases: string[] = [];
  let name = raw
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

  // Parentheticals and [brackets]: a former name, or a short name.
  name = name.replace(/\s*[([]([^)\]]*)[)\]]/g, (_, inner: string) => {
    const former = inner.match(/^formerly(?: known as)?\s+(.+)$/i);
    if (former) aliases.push(former[1].trim());
    else if (inner.trim().split(/\s+/).length <= 4) aliases.push(inner.trim());
    return "";
  });

  // "Californians, The" → "The Californians"
  name = name.replace(/^(.+),\s*The$/i, "The $1");

  const asuc = name.match(/^ASUC\s*[-–:]\s*(.+)$/);
  if (asuc) {
    aliases.push(name);
    name = asuc[1];
  }

  name = name
    .replace(/,\s*[A-Z][\w ]* Chapter$/, "") // ", Alpha Epsilon Chapter"
    .replace(/,?\s*(Inc\.?|Incorporated)$/i, "")
    .replace(/,\s*(Latin[oa]?\s+)?(Fraternity|Sorority)\b/i, " $1$2") // "Phi Beta Sigma, Fraternity"
    .replace(/,?\s*(Inc\.?|Incorporated)$/i, "")
    .replace(/\s+/g, " ")
    .replace(/[,\s]+$/, "")
    .trim();

  // Greek chapters are usually said without the trailing descriptor: "Lambda Theta Phi Latin Fraternity" → "Lambda Theta Phi".
  const bare = name.replace(/\s+(Latin[oa]?\s+|Latin\s+)?(Fraternity|Sorority)$/i, "").trim();
  if (bare !== name && bare.split(" ").length >= 2) aliases.push(bare);

  return { name, aliases: uniq(aliases.map((a) => a.trim()).filter((a) => a && norm(a) !== norm(name))) };
}

const hasAny = (categories: string[], needles: string[]) =>
  categories.some((c) => needles.some((n) => c.toLowerCase().includes(n.toLowerCase())));

/** Pure: orgs → candidates for one spec. */
export function callinkCandidates(orgs: CallinkOrg[], spec: CallinkSpec): Candidate[] {
  const keywords = spec.keywords ? new RegExp(spec.keywords, "i") : null;
  const byName = new Map<string, Candidate>();
  for (const org of orgs) {
    if (NOT_AN_ORG.test(org.name)) continue;
    const typed = org.categories.filter((c) => !NON_TYPE_CATEGORY.test(c));
    if (typed.length > 0 && typed.every((c) => hasAny([c], ADMIN_CATEGORIES))) continue;
    if (spec.include && !hasAny(org.categories, spec.include)) continue;
    if (spec.exclude && hasAny(org.categories, spec.exclude)) continue;
    if (keywords && !keywords.test(spec.nameOnly ? org.name : `${org.name} ${org.summary}`)) continue;
    const { name, aliases } = cleanOrgName(org.name);
    const key = norm(name);
    if (!key || byName.has(key)) continue;
    byName.set(key, { name, aliases, ids: {}, attrs: {}, sourceUrl: org.url || undefined });
  }
  return [...byName.values()];
}

export function callink(spec: CallinkSpec, root: string = process.cwd()): Candidate[] {
  const file = join(root, spec.file ?? DEFAULT_CALLINK_FILE);
  return callinkCandidates(parseCallinkTsv(readFileSync(file, "utf8")), spec);
}
