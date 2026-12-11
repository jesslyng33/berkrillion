/**
 * Any web page as a candidate list.
 * - render: false (default) fetches the HTML directly and converts it to text lines (cheap, cached).
 * - render: true uses Firecrawl (FIRECRAWL_API_KEY) for JavaScript-heavy pages and works on its markdown.
 * A spec's `itemPattern` regex runs per line (multiline); capture group 1 is the name, optional group 2 an alias.
 */
import { fetchJson, fetchText } from "../http";
import { decodeEntities, norm } from "../text";
import type { Candidate } from "../types";

const FIRECRAWL = "https://api.firecrawl.dev/v2/scrape"; // v1 was retired in 2026

/** Pure: HTML → text with one line per block element (so per-line regexes work). */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(br|\/p|\/li|\/h[1-6]|\/tr|\/div|\/dt|\/dd|\/td|\/th|\/a)\b[^>]*>/gi, "$&\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Pure: text → candidates using the spec's item pattern (group 1 = name, group 2 = optional alias). */
export function extractItems(text: string, itemPattern: string, sourceUrl: string): Candidate[] {
  const re = new RegExp(itemPattern, "gm");
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const m of text.matchAll(re)) {
    const name = m[1]?.replace(/\s+/g, " ").trim();
    if (!name || seen.has(norm(name))) continue;
    seen.add(norm(name));
    const alias = m[2]?.trim();
    out.push({ name, aliases: alias && norm(alias) !== norm(name) ? [alias] : [], ids: {}, attrs: {}, sourceUrl });
  }
  return out;
}

async function rendered(url: string): Promise<string | null> {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) {
    console.warn(`  ! render skipped (no FIRECRAWL_API_KEY in .env.local): ${url}`);
    return null;
  }
  const json = await fetchJson<{ success: boolean; data?: { markdown?: string } }>(FIRECRAWL, {
    method: "POST",
    // waitFor: give JavaScript-built lists (e.g. berkeleyclubs.com) time to render before capture.
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true, waitFor: 4000 }),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    ttlDays: 14,
  });
  if (!json.success || !json.data?.markdown) throw new Error(`Firecrawl returned no markdown for ${url}`);
  return json.data.markdown;
}

/** `raw: true` runs the pattern on the page's HTML itself (to filter by class or attribute), names are then de-tagged. */
export async function page(url: string, itemPattern: string, render = false, raw = false): Promise<Candidate[]> {
  if (raw && !render) {
    const html = await fetchText(url, { ttlDays: 14 });
    return extractItems(html, itemPattern, url).map((c) => ({ ...c, name: htmlToText(c.name).replace(/\n/g, " ").trim() })).filter((c) => c.name);
  }
  const text = render ? await rendered(url) : htmlToText(await fetchText(url, { ttlDays: 14 }));
  return text ? extractItems(text, itemPattern, url) : [];
}
