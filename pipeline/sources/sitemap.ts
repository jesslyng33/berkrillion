/**
 * A site's pages, found through its sitemap: one candidate per page (e.g. one per club page of a club directory).
 * Each page is fetched plainly (no rendering) and cached; the per-host throttle in http.ts keeps this polite.
 * - namePattern: group 1 = the name (e.g. from the <title>)
 * - aliasesPattern: group 1 = a JSON array of strings; only name-like ones (acronyms, short capitalized names) are kept
 * - filterPattern: group 1 = a JSON array of category labels, kept as attrs.filters ("A|B")
 * - include: keep only pages with at least one of these category labels
 */
import { fetchText } from "../http";
import { decodeEntities, norm } from "../text";
import type { Candidate } from "../types";

export interface SitemapSpec {
  url: string;
  urlPattern: string;
  namePattern: string;
  aliasesPattern?: string;
  filterPattern?: string;
  include?: string[];
  stripFromName?: string;
}

/** Pure: page URLs in a sitemap that match the pattern. */
export function sitemapUrls(xml: string, urlPattern: string): string[] {
  const re = new RegExp(urlPattern);
  return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decodeEntities(m[1])).filter((u) => re.test(u)))];
}

/** Pure: a JSON string array embedded in a page (possibly inside escaped Next.js flight data). */
export function embeddedArray(html: string, pattern: string | undefined): string[] {
  if (!pattern) return [];
  const m = html.match(new RegExp(pattern));
  if (!m?.[1]) return [];
  try {
    const parsed: unknown = JSON.parse(m[1].replace(/\\"/g, '"'));
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** A tag that is another name for the thing (an acronym or a short capitalized name), not a description. */
export function isNameLike(tag: string): boolean {
  const t = tag.trim();
  if (/^[A-Z0-9][A-Z0-9@&.+\-]{1,7}$/.test(t)) return true;
  const words = t.split(/\s+/);
  return words.length >= 2 && words.length <= 3 && words.every((w) => /^[A-Z0-9]/.test(w));
}

/**
 * Pure: a directory's listing name → the name players use, plus former names as aliases:
 * "Noetherian Ring, The" → "The Noetherian Ring"; "Cal Bhangra (formerly Golden Bear Competitive Bhangra)" →
 * "Cal Bhangra" + alias; "Future Advancers of Science and Technology - 2023-24" → without the year.
 */
export function cleanListingName(raw: string): { name: string; aliases: string[] } {
  let name = decodeEntities(decodeEntities(raw)).replace(/\s+/g, " ").trim();
  const aliases: string[] = [];
  const formerly = name.match(/^(.*?)\s*\((?:formerly|previously)(?: known as)?:?\s*([^)]+)\)\s*(.*)$/i);
  if (formerly) {
    aliases.push(formerly[2].trim());
    name = `${formerly[1]} ${formerly[3]}`.trim();
  }
  name = name.replace(/\s+-\s+\d{4}(-\d{2,4})?$/, "");
  const the = name.match(/^(.*),\s*The$/i);
  if (the) name = `The ${the[1]}`;
  return { name: name.replace(/\s+/g, " ").trim(), aliases };
}

/** Pure: one page → a candidate, or null when it has no name or is filtered out. */
export function pageCandidate(html: string, url: string, spec: SitemapSpec): Candidate | null {
  const raw = html.match(new RegExp(spec.namePattern))?.[1];
  const listed = raw ? decodeEntities(raw).replace(spec.stripFromName ? new RegExp(spec.stripFromName) : /$^/, "") : "";
  const { name, aliases: former } = cleanListingName(listed);
  if (!name) return null;
  const filters = embeddedArray(html, spec.filterPattern);
  if (spec.include?.length && !filters.some((f) => spec.include!.includes(f))) return null;
  const tags = embeddedArray(html, spec.aliasesPattern).filter(isNameLike);
  const aliases = [...new Set([...former, ...tags].filter((a) => norm(a) !== norm(name)))];
  return { name, aliases, ids: {}, attrs: filters.length ? { filters: filters.join("|") } : {}, sourceUrl: url };
}

export async function sitemapPages(spec: SitemapSpec): Promise<Candidate[]> {
  const urls = sitemapUrls(await fetchText(spec.url, { ttlDays: 7 }), spec.urlPattern);
  const out: Candidate[] = [];
  for (const url of urls) {
    try {
      const c = pageCandidate(await fetchText(url, { ttlDays: 30 }), url, spec);
      if (c) out.push(c);
    } catch (err) {
      console.warn(`  ! ${url}: ${(err as Error).message}`);
    }
  }
  return out;
}
