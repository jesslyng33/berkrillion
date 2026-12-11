/**
 * Builds or extends the Berkeley text corpus: `npm run data:corpus [-- --only dailycal|berkeleyside|reddit]`.
 * Sources run in parallel (different hosts); each is incremental and polite (see http.ts throttling).
 */
import "../env";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson, fetchText, httpStats } from "../http";
import { articleText, decodeEntities, norm } from "../text";
import { appendDocs, CORPUS_DIR, corpusStats, type Doc, knownIds } from "./store";

const CONFIG = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "config.json"), "utf8"));
const FLUSH_EVERY = 50;

/** Fetch pages one by one (host-throttled), flushing to disk as we go so an interrupted run keeps its work. */
async function collectArticles(source: string, items: { id: string; url: string; date: string }[]): Promise<void> {
  const have = knownIds(source);
  const todo = items.filter((x) => !have.has(x.id));
  console.log(`[${source}] ${have.size} stored, ${todo.length} to fetch`);
  let buffer: Doc[] = [];
  let done = 0;
  for (const item of todo) {
    try {
      const text = norm(articleText(await fetchText(item.url, { noCache: true })));
      if (text.length > 200) buffer.push({ id: item.id, date: item.date, text });
    } catch (err) {
      console.warn(`[${source}] skip ${item.url}: ${(err as Error).message}`);
    }
    if (++done % FLUSH_EVERY === 0) {
      appendDocs(source, buffer);
      buffer = [];
      console.log(`[${source}] ${done}/${todo.length}`);
    }
  }
  appendDocs(source, buffer);
}

async function dailycal(): Promise<void> {
  const max: number = CONFIG.dailycal.maxArticles;
  const items: { id: string; url: string; date: string }[] = [];
  for (let offset = 0; items.length < max; offset += 100) {
    const rss = await fetchText(`https://www.dailycal.org/search/?f=rss&t=article&l=100&o=${offset}&s=start_time&sd=desc`, { ttlDays: 1 });
    const found = [...rss.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>[\s\S]*?<pubDate>([^<]+)<\/pubDate>[\s\S]*?<\/item>/g)];
    if (!found.length) break;
    for (const m of found) {
      const url = decodeEntities(m[1].trim());
      items.push({ id: url.match(/article_([0-9a-f-]+)/)?.[1] ?? url, url, date: new Date(m[2]).toISOString().slice(0, 10) });
    }
  }
  await collectArticles("dailycal", items.slice(0, max));
}

async function berkeleyside(): Promise<void> {
  const max: number = CONFIG.berkeleyside.maxArticles;
  const index = await fetchText("https://www.berkeleyside.org/sitemap_index.xml", { ttlDays: 1 });
  // Yoast numbers post sitemaps oldest → newest, so read from the highest number down.
  const maps = [...index.matchAll(/<loc>([^<]*post-sitemap\d*\.xml)<\/loc>/g)]
    .map((m) => m[1])
    .sort((a, b) => Number(b.match(/(\d+)\.xml$/)?.[1] ?? 1) - Number(a.match(/(\d+)\.xml$/)?.[1] ?? 1));
  const items: { id: string; url: string; date: string }[] = [];
  for (const map of maps) {
    const xml = await fetchText(map, { ttlDays: 1 });
    const entries = [...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)]
      .map((m) => ({ id: m[1], url: m[1], date: (m[2] ?? "").slice(0, 10) }))
      .filter((e) => /\/\d{4}\/\d{2}\/\d{2}\//.test(e.url))
      .sort((a, b) => b.url.localeCompare(a.url));
    items.push(...entries);
    if (items.length >= max) break;
  }
  await collectArticles("berkeleyside", items.slice(0, max));
}

interface ArcticItem {
  id: string;
  created_utc: number;
  title?: string;
  selftext?: string;
  body?: string;
}

const WINDOW_SECONDS = 30 * 86_400;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Arctic Shift answers busy queries with {"error": "Timeout…"} and sometimes sends good data with HTTP 422;
 * retry the former, accept the latter. Not HTTP-cached: the corpus file itself is the cache.
 */
async function arcticPage(url: string): Promise<ArcticItem[]> {
  for (let attempt = 1; attempt <= 10; attempt++) {
    const json = await fetchJson<{ data: ArcticItem[] | null; error?: string }>(url, { noCache: true, acceptStatus: [422] });
    if (json.data) return json.data;
    await sleep(Math.min(60_000, 3000 * 2 ** (attempt - 1)));
  }
  throw new Error(`Arctic Shift kept timing out: ${url}`);
}

/** Resume point: the newest stored day for a source (so reruns don't rescan everything). */
function newestStoredDay(source: string): number | null {
  const file = path.join(CORPUS_DIR, `${source}.jsonl`);
  if (!fs.existsSync(file)) return null;
  let newest = "";
  for (const line of fs.readFileSync(file, "utf8").split("\n")) if (line) newest = (JSON.parse(line) as Doc).date > newest ? (JSON.parse(line) as Doc).date : newest;
  return newest ? Math.floor(new Date(newest).getTime() / 1000) : null;
}

/**
 * r/berkeley via the Arctic Shift archive API, walked in 30-day windows (unbounded queries time out).
 * Only text fields are requested: no usernames are ever fetched or stored.
 */
async function redditKind(kind: "posts" | "comments", max: number): Promise<void> {
  const source = `reddit-${kind}`;
  const have = knownIds(source);
  const fields = kind === "posts" ? "id,created_utc,title,selftext" : "id,created_utc,body";
  const now = Math.floor(Date.now() / 1000);
  let total = have.size;
  const since = Math.floor(new Date(CONFIG.reddit.since).getTime() / 1000);
  for (let start = Math.max(since, newestStoredDay(source) ?? since); start < now && total < max; start += WINDOW_SECONDS) {
    const end = Math.min(start + WINDOW_SECONDS, now);
    let after = start;
    while (total < max) {
      let page: ArcticItem[];
      try {
        page = await arcticPage(
          `https://arctic-shift.photon-reddit.com/api/${kind}/search?subreddit=${CONFIG.reddit.subreddit}&limit=100&sort=asc&after=${after}&before=${end}&fields=${fields}`,
        );
      } catch (err) {
        // One stuck window shouldn't stop the run; a later rerun can fill it in.
        console.warn(`[${source}] skipping rest of window ending ${new Date(end * 1000).toISOString().slice(0, 10)}: ${(err as Error).message}`);
        break;
      }
      if (!page.length) break;
      const docs: Doc[] = [];
      for (const it of page) {
        if (have.has(it.id)) continue;
        have.add(it.id);
        const raw = [it.title, it.selftext, it.body].filter((s) => s && s !== "[deleted]" && s !== "[removed]").join("\n");
        const text = norm(raw);
        if (text.length > 20) docs.push({ id: it.id, date: new Date(it.created_utc * 1000).toISOString().slice(0, 10), text });
      }
      appendDocs(source, docs);
      total += docs.length;
      const last = page[page.length - 1].created_utc;
      after = last > after ? last : after + 1;
      if (page.length < 100) break;
    }
    console.log(`[${source}] through ${new Date(end * 1000).toISOString().slice(0, 10)}: ${total}`);
  }
  console.log(`[${source}] done: ${total}`);
}

async function reddit(): Promise<void> {
  await redditKind("posts", CONFIG.reddit.maxPosts);
  await redditKind("comments", CONFIG.reddit.maxComments);
}

const SOURCES: Record<string, () => Promise<void>> = { dailycal, berkeleyside, reddit };

async function main(): Promise<void> {
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
  const run = only ? { [only]: SOURCES[only] } : SOURCES;
  if (only && !SOURCES[only]) throw new Error(`Unknown corpus source "${only}". Use one of: ${Object.keys(SOURCES).join(", ")}`);
  await Promise.all(
    Object.entries(run).map(([name, fn]) => fn().catch((err) => console.error(`[${name}] FAILED:`, (err as Error).message))),
  );
  console.log("corpus documents:", corpusStats(), "http:", httpStats);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
