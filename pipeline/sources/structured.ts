/** Small generic sources: any JSON API, a Wikipedia category, and a hand-curated list stored in the spec. */
import { fetchJson } from "../http";
import { norm, uniq } from "../text";
import type { Candidate } from "../types";

/** Pure: follow a dotted path ("data.items") into a JSON value. */
export function atPath(value: unknown, dotted: string): unknown {
  return dotted ? dotted.split(".").reduce<unknown>((v, key) => (v && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined), value) : value;
}

/** Pure: JSON items → candidates. `nameField` / `aliasFields` are dotted paths inside each item. */
export function parseJsonItems(json: unknown, itemsPath: string, nameField: string, aliasFields: string[], sourceUrl: string): Candidate[] {
  const items = atPath(json, itemsPath);
  if (!Array.isArray(items)) throw new Error(`No array at "${itemsPath}" in ${sourceUrl}`);
  const byName = new Map<string, Candidate>();
  for (const item of items) {
    const name = String(atPath(item, nameField) ?? "").trim();
    if (!name || byName.has(norm(name))) continue;
    const aliases = uniq(aliasFields.map((f) => String(atPath(item, f) ?? "").trim()).filter((a) => a && norm(a) !== norm(name)));
    byName.set(norm(name), { name, aliases, ids: {}, attrs: {}, sourceUrl });
  }
  return [...byName.values()];
}

export async function jsonSource(url: string, itemsPath: string, nameField: string, aliasFields: string[] = []): Promise<Candidate[]> {
  return parseJsonItems(await fetchJson<unknown>(url, { ttlDays: 7 }), itemsPath, nameField, aliasFields, url);
}

/**
 * Pure: Wikipedia article title → answer name. Drops disambiguation ("Joe Cooper (kicker)" → "Joe Cooper") and
 * place qualifiers ("Nob Hill, San Francisco" → "Nob Hill", "Ingleside, San Francisco, California" → "Ingleside").
 */
export const titleToName = (title: string): string =>
  title
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/,\s.*$/, "")
    .trim();

/** Articles (namespace 0) in an English Wikipedia category; each keeps its title for pageviews. */
export async function wikipediaCategory(category: string): Promise<Candidate[]> {
  const out: Candidate[] = [];
  let cont: string | undefined;
  do {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&list=categorymembers&cmnamespace=0&cmlimit=500&format=json&formatversion=2` +
      `&cmtitle=${encodeURIComponent(category.startsWith("Category:") ? category : `Category:${category}`)}` +
      (cont ? `&cmcontinue=${encodeURIComponent(cont)}` : "");
    const json = await fetchJson<{ query?: { categorymembers?: { title: string }[] }; continue?: { cmcontinue?: string } }>(url, { ttlDays: 30 });
    for (const m of json.query?.categorymembers ?? []) {
      if (/^(List|Lists|Outline|Index) of /i.test(m.title)) continue; // overview pages, not answers
      out.push({ name: titleToName(m.title), aliases: [], ids: { wikipedia: m.title }, attrs: {}, sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(m.title.replace(/ /g, "_"))}` });
    }
    cont = json.continue?.cmcontinue;
  } while (cont);
  return out;
}

export interface ListItem {
  name: string;
  aliases?: string[];
  source?: string;
  wikipedia?: string;
  /** Pin this answer's tier (overrides signals and curated tiers, but not `locked` answers). */
  tier?: string;
}

/** A hand-curated list kept in the spec itself (for prompts no structured source covers). */
export function listSource(items: ListItem[]): Candidate[] {
  return items.map((i) => ({ name: i.name, aliases: i.aliases ?? [], ids: i.wikipedia ? { wikipedia: i.wikipedia } : {}, attrs: (i.tier ? { tier: i.tier } : {}) as Candidate["attrs"], sourceUrl: i.source }));
}
