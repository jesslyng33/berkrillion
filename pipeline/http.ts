/**
 * Polite, cached HTTP for the pipeline.
 * - Every response is cached on disk (pipeline/.cache/http), keyed by method + URL + body, so reruns are free.
 * - One request at a time per host, with a minimum gap, plus retry with backoff on 429/5xx.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CACHE_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".cache");
const HTTP_CACHE = path.join(CACHE_ROOT, "http");
const USER_AGENT = "krillion-data-pipeline/0.1 (Berkeley trivia game; educational, low volume)";
const DEFAULT_GAP_MS = 300;
const HOST_GAP_MS: Record<string, number> = {
  "query.wikidata.org": 1000,
  "overpass-api.de": 2000,
  "arctic-shift.photon-reddit.com": 1200,
  "en.wikipedia.org": 400,
};
const MAX_TRIES = 6;
const MAX_RETRY_WAIT_MS = 120_000;

export const httpStats = { network: 0, cached: 0 };

export interface FetchOptions {
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
  /** How long a cached response stays fresh. Default 30 days. */
  ttlDays?: number;
  /** Skip the disk cache entirely (for large one-off pages whose text is stored elsewhere). */
  noCache?: boolean;
  /** Non-2xx statuses whose body is still usable (some APIs send data with a 422). */
  acceptStatus?: number[];
  /** Only cache (and return) a response that passes this check; a cached response failing it is refetched. */
  validate?: (text: string) => boolean;
}

const hostQueues = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs fn after the previous request to the same host finished, keeping a minimum gap. */
function throttled<T>(host: string, fn: () => Promise<T>): Promise<T> {
  const gap = HOST_GAP_MS[host] ?? DEFAULT_GAP_MS;
  const prev = hostQueues.get(host) ?? Promise.resolve();
  const next = prev.then(async () => {
    try {
      return await fn();
    } finally {
      await sleep(gap);
    }
  });
  hostQueues.set(host, next.catch(() => undefined));
  return next;
}

export function cacheKey(url: string, opts: FetchOptions = {}): string {
  return createHash("sha256").update(`${opts.method ?? "GET"} ${url}\n${opts.body ?? ""}`).digest("hex");
}

function cachePath(key: string): string {
  return path.join(HTTP_CACHE, key.slice(0, 2), `${key}.txt`);
}

function readCache(key: string, ttlDays: number): string | null {
  const file = cachePath(key);
  if (!fs.existsSync(file)) return null;
  const ageDays = (Date.now() - fs.statSync(file).mtimeMs) / 86_400_000;
  return ageDays <= ttlDays ? fs.readFileSync(file, "utf8") : null;
}

function writeCache(key: string, text: string): void {
  const file = cachePath(key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

async function fetchWithRetry(url: string, opts: FetchOptions): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      body: opts.body,
      headers: { "user-agent": USER_AGENT, ...opts.headers },
      redirect: "follow",
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok || opts.acceptStatus?.includes(res.status)) return await res.text();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_TRIES) throw new Error(`HTTP ${res.status} for ${url}`);
    // Honor Retry-After, but never wait more than MAX_RETRY_WAIT_MS per attempt (a huge value would hang the run).
    const retryAfter = Number(res.headers.get("retry-after"));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
    await sleep(Math.min(wait, MAX_RETRY_WAIT_MS));
  }
}

/** GET/POST text through the cache. Throws on non-retryable HTTP errors. */
export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const key = cacheKey(url, opts);
  if (!opts.noCache) {
    const hit = readCache(key, opts.ttlDays ?? 30);
    if (hit !== null && (!opts.validate || opts.validate(hit))) {
      httpStats.cached++;
      return hit;
    }
  }
  const host = new URL(url).hostname;
  const text = await throttled(host, () => fetchWithRetry(url, opts));
  httpStats.network++;
  if (opts.validate && !opts.validate(text)) throw new Error(`Invalid response from ${url}: ${text.slice(0, 160).replace(/\s+/g, " ")}`);
  if (!opts.noCache) writeCache(key, text);
  return text;
}

const isJson = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** JSON through the cache; a response that isn't JSON is never cached. */
export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const text = await fetchText(url, { ...opts, validate: (t) => isJson(t) && (opts.validate?.(t) ?? true) });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Not JSON from ${url}: ${text.slice(0, 120)}`);
  }
}

/** Binary download through the cache (e.g. spreadsheets). */
export async function fetchBuffer(url: string, opts: FetchOptions = {}): Promise<Buffer> {
  const key = cacheKey(url, opts) + ".bin";
  const file = cachePath(key);
  if (fs.existsSync(file) && (Date.now() - fs.statSync(file).mtimeMs) / 86_400_000 <= (opts.ttlDays ?? 30)) {
    httpStats.cached++;
    return fs.readFileSync(file);
  }
  const host = new URL(url).hostname;
  const buf = await throttled(host, async () => {
    const res = await fetch(url, { headers: { "user-agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return Buffer.from(await res.arrayBuffer());
  });
  httpStats.network++;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}
