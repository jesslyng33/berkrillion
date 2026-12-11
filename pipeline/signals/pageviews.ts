/**
 * English Wikipedia pageviews, batched 50 titles per request (the per-article REST endpoint rate-limits hard).
 * Value = median daily views over the last 60 days × 365, so one-day spikes don't dominate.
 * Candidates with only a Wikidata id get their English title resolved first (also batched).
 */
import { fetchJson } from "../http";
import type { Candidate } from "../types";

const WIKI_API = "https://en.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const BATCH = 50;

const chunks = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Fill ids.wikipedia from Wikidata sitelinks for candidates that only have a QID. */
export async function resolveTitles(cands: Candidate[]): Promise<void> {
  const need = cands.filter((c) => !c.ids.wikipedia && c.ids.wikidata);
  for (const group of chunks(need, BATCH)) {
    const ids = [...new Set(group.map((c) => c.ids.wikidata!))].join("|");
    const json = await fetchJson<{ entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }> }>(
      `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(ids)}&props=sitelinks&sitefilter=enwiki&format=json`,
      { ttlDays: 60 },
    );
    for (const c of group) {
      const title = json.entities?.[c.ids.wikidata!]?.sitelinks?.enwiki?.title;
      if (title) c.ids.wikipedia = title;
    }
  }
}

interface PvResponse {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: { title: string; missing?: boolean; pageviews?: Record<string, number | null> }[];
  };
}

/** Pure: one API response → yearly views keyed by the *requested* title (following normalization/redirects). */
export function parsePageviews(json: PvResponse, requested: string[]): Record<string, number> {
  const step = (list: { from: string; to: string }[] | undefined) => new Map((list ?? []).map((x) => [x.from, x.to]));
  const normalized = step(json.query?.normalized);
  const redirects = step(json.query?.redirects);
  const views = new Map<string, number>();
  for (const p of json.query?.pages ?? []) {
    if (p.missing || !p.pageviews) continue;
    const daily = Object.values(p.pageviews).filter((v): v is number => typeof v === "number");
    views.set(p.title, Math.round(median(daily) * 365));
  }
  const out: Record<string, number> = {};
  for (const t of requested) {
    const n = normalized.get(t) ?? t;
    const final = redirects.get(n) ?? n;
    if (views.has(final)) out[t] = views.get(final)!;
  }
  return out;
}

/**
 * The API spreads one batch's views across several responses: each carries `continue.pvipcontinue` until done,
 * and a page's views arrive in only one of them. Pure: merge those responses into one.
 */
export function mergePageviewResponses(responses: PvResponse[]): PvResponse {
  const pages = new Map<string, { title: string; missing?: boolean; pageviews?: Record<string, number | null> }>();
  for (const r of responses) {
    for (const p of r.query?.pages ?? []) {
      const cur = pages.get(p.title) ?? { title: p.title, missing: p.missing };
      if (p.pageviews) cur.pageviews = { ...(cur.pageviews ?? {}), ...p.pageviews };
      pages.set(p.title, cur);
    }
  }
  const first = responses[0]?.query ?? {};
  return { query: { normalized: first.normalized, redirects: first.redirects, pages: [...pages.values()] } };
}

/** Yearly pageviews per candidate index (0 when there is no article). */
export async function pageviews(cands: Candidate[]): Promise<number[]> {
  await resolveTitles(cands);
  const titles = [...new Set(cands.map((c) => c.ids.wikipedia).filter((t): t is string => Boolean(t)))];
  const byTitle: Record<string, number> = {};
  for (const group of chunks(titles, BATCH)) {
    const base = `${WIKI_API}?action=query&prop=pageviews&pvipdays=60&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(group.join("|"))}`;
    const responses: PvResponse[] = [];
    let cont: Record<string, string> | undefined;
    do {
      const extra = cont ? "&" + new URLSearchParams(cont).toString() : "";
      const json = await fetchJson<PvResponse & { continue?: Record<string, string> }>(base + extra, { ttlDays: 14 });
      responses.push(json);
      cont = json.continue;
    } while (cont && responses.length < 20);
    Object.assign(byTitle, parsePageviews(mergePageviewResponses(responses), group));
  }
  return cands.map((c) => (c.ids.wikipedia ? byTitle[c.ids.wikipedia] ?? 0 : 0));
}
