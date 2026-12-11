/**
 * Fame signals tied to the exact Wikipedia/Wikidata entity rather than to a name (two people can share a name;
 * an entity can't be confused with another):
 * - `sitelinks`: how many language Wikipedias have an article on the entity. Robust, slow-moving, hard to spike.
 * - `relevantArticles`: checks that an article really is about the right person (links to a Berkeley/Cal page),
 *   so a hand-listed "George Dixon" linked to the wrong George Dixon gets no fame from someone else's page.
 */
import { fetchJson } from "../http";
import type { Candidate } from "../types";

const WIKI_API = "https://en.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const BATCH = 50;
/** Sitelinks to projects that aren't language Wikipedias. */
const NOT_A_WIKIPEDIA = new Set(["commonswiki", "specieswiki", "metawiki", "wikidatawiki", "mediawikiwiki", "sourceswiki"]);

const chunks = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

type Entities = { entities?: Record<string, { sitelinks?: Record<string, unknown> }> };

/** Pure: wbgetentities JSON → number of language-Wikipedia articles per QID. */
export function parseSitelinkCounts(json: Entities): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [qid, e] of Object.entries(json.entities ?? {})) {
    out[qid] = Object.keys(e.sitelinks ?? {}).filter((k) => k.endsWith("wiki") && !NOT_A_WIKIPEDIA.has(k)).length;
  }
  return out;
}

interface Page {
  title: string;
  missing?: boolean;
  pageprops?: { wikibase_item?: string; disambiguation?: string };
}

interface PagesResponse {
  query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: Page[] };
}

/** Pure: maps each requested title to its page (following normalization and redirects). */
export function pagesByRequestedTitle(json: PagesResponse, requested: string[]): Record<string, Page> {
  const step = (list: { from: string; to: string }[] | undefined) => new Map((list ?? []).map((x) => [x.from, x.to]));
  const normalized = step(json.query?.normalized);
  const redirects = step(json.query?.redirects);
  const pages = new Map((json.query?.pages ?? []).filter((p) => !p.missing).map((p) => [p.title, p]));
  const out: Record<string, Page> = {};
  for (const t of requested) {
    const n = normalized.get(t) ?? t;
    const page = pages.get(redirects.get(n) ?? n);
    if (page) out[t] = page;
  }
  return out;
}

/** QID (and disambiguation flag) per English Wikipedia title. */
async function pageProps(titles: string[]): Promise<Record<string, { qid?: string; disambiguation: boolean }>> {
  const out: Record<string, { qid?: string; disambiguation: boolean }> = {};
  for (const group of chunks(titles, BATCH)) {
    const json = await fetchJson<PagesResponse>(
      `${WIKI_API}?action=query&prop=pageprops&ppprop=wikibase_item|disambiguation&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(group.join("|"))}`,
      { ttlDays: 60 },
    );
    for (const [t, p] of Object.entries(pagesByRequestedTitle(json, group))) {
      out[t] = { qid: p.pageprops?.wikibase_item, disambiguation: p.pageprops?.disambiguation !== undefined };
    }
  }
  return out;
}

interface LinksResponse {
  continue?: Record<string, string>;
  query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: (Page & { links?: { title: string }[] })[] };
}

/** Pure: requested titles whose page links to at least one target (following normalization and redirects). */
export function titlesLinkingTo(responses: LinksResponse[], requested: string[]): Set<string> {
  const linked = new Set<string>();
  for (const r of responses) for (const p of r.query?.pages ?? []) if (p.links?.length) linked.add(p.title);
  const step = (list: { from: string; to: string }[] | undefined) => new Map((list ?? []).map((x) => [x.from, x.to]));
  const first = responses[0]?.query;
  const normalized = step(first?.normalized);
  const redirects = step(first?.redirects);
  return new Set(requested.filter((t) => linked.has(redirects.get(normalized.get(t) ?? t) ?? normalized.get(t) ?? t)));
}

/** Titles whose article links to any of `targets` (e.g. "University of California, Berkeley"). */
async function linkingTo(titles: string[], targets: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const group of chunks(titles, BATCH)) {
    const base = `${WIKI_API}?action=query&prop=links&pllimit=max&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(group.join("|"))}&pltitles=${encodeURIComponent(targets.join("|"))}`;
    const responses: LinksResponse[] = [];
    let cont: Record<string, string> | undefined;
    do {
      const json = await fetchJson<LinksResponse>(base + (cont ? "&" + new URLSearchParams(cont).toString() : ""), { ttlDays: 60 });
      responses.push(json);
      cont = json.continue;
    } while (cont && responses.length < 20);
    for (const t of titlesLinkingTo(responses, group)) out.add(t);
  }
  return out;
}

/**
 * New candidates whose Wikipedia link is trustworthy: disambiguation pages are dropped, and when `targets` are given,
 * articles that link to none of those Berkeley/Cal pages are dropped (their QID too, unless it came from a Wikidata query,
 * which already proved the link). Returns the cleaned candidates and the names that lost their article.
 */
export async function relevantArticles(cands: Candidate[], targets: string[]): Promise<{ cands: Candidate[]; dropped: string[] }> {
  const titles = [...new Set(cands.map((c) => c.ids.wikipedia).filter((t): t is string => Boolean(t)))];
  const props = await pageProps(titles);
  const linked = targets.length ? await linkingTo(titles, targets) : new Set<string>();
  const dropped: string[] = [];
  const out = cands.map((c) => {
    const t = c.ids.wikipedia;
    if (!t) return c;
    const p = props[t];
    const fromQuery = c.attrs.fromWikidataQuery === 1;
    const bad = !p || p.disambiguation || (targets.length > 0 && !fromQuery && !linked.has(t));
    if (bad) {
      dropped.push(c.name);
      return { ...c, ids: { ...c.ids, wikipedia: undefined, wikidata: fromQuery ? c.ids.wikidata : undefined } };
    }
    return c.ids.wikidata ? c : { ...c, ids: { ...c.ids, wikidata: p.qid } };
  });
  return { cands: out, dropped };
}

/** Language-Wikipedia count per candidate index (0 without a QID). */
export async function sitelinks(cands: Candidate[]): Promise<number[]> {
  const qids = [...new Set(cands.map((c) => c.ids.wikidata).filter((q): q is string => Boolean(q)))];
  const counts: Record<string, number> = {};
  for (const group of chunks(qids, BATCH)) {
    const json = await fetchJson<Entities>(`${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(group.join("|"))}&props=sitelinks&format=json`, {
      ttlDays: 60,
    });
    Object.assign(counts, parseSitelinkCounts(json));
  }
  return cands.map((c) => (c.ids.wikidata ? counts[c.ids.wikidata] ?? 0 : 0));
}
