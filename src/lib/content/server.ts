import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Prompt } from "@/data/schema";
import { supabaseServer } from "@/lib/leaderboard/server";
import { hasLocalContent, localContentVersion, readLocalFiles } from "./localFiles";
import { filesToRows, rowsToFiles, type AnswerRow, type ContentRows, type DayRow, type PromptRow } from "./rows";
import { loadDay, rowsStore, skeletonFromRows, type AnswerLookup, type ContentStore, type Skeleton } from "./store";

/**
 * The prompt bank on the server. Production reads Supabase (content_* tables); `npm run dev` reads the local files
 * (see contentSource). Never imported by browser code.
 *
 * Caching: the skeleton (questions, no answers) and each day's prompts stay in memory for CACHE_MS, so a
 * `npm run content:push` is live within that time. Only a handful of days are kept, so memory doesn't grow with
 * the bank.
 */

const CACHE_MS = 5 * 60_000;
const MAX_CACHED_DAYS = 8;
const PAGE = 1000;

export class ContentUnavailableError extends Error {
  constructor() {
    super("The prompt bank isn't available: Supabase isn't configured and the local files aren't here.");
  }
}

/** Supabase returns at most 1000 rows a request: read a whole table page by page. */
async function selectAll<T>(db: SupabaseClient, table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select(columns).order("position").range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

function supabaseStore(db: SupabaseClient): ContentStore {
  return {
    async skeleton(): Promise<Skeleton> {
      const [prompts, days] = await Promise.all([
        selectAll<Pick<PromptRow, "id" | "bucket" | "position" | "answer_count" | "raw">>(db, "content_prompts", "id, bucket, position, answer_count, raw"),
        selectAll<Pick<DayRow, "position" | "raw">>(db, "content_days", "position, raw"),
      ]);
      return skeletonFromRows(prompts, days);
    },
    async answers(ids): Promise<AnswerLookup> {
      const { data, error } = await db.from("content_answers").select("prompt_id, bucket, category, answers").in("prompt_id", [...ids]);
      if (error) throw new Error(`Could not read content_answers: ${error.message}`);
      return new Map(((data ?? []) as Pick<AnswerRow, "prompt_id" | "bucket" | "category" | "answers">[]).map((r) => [r.prompt_id, r]));
    },
    async files() {
      const [prompts, answers, days] = await Promise.all([
        selectAll<PromptRow>(db, "content_prompts", "*"),
        selectAll<AnswerRow>(db, "content_answers", "*"),
        selectAll<DayRow>(db, "content_days", "*"),
      ]);
      return rowsToFiles({ prompts, answers, days } satisfies ContentRows);
    },
  };
}

/** Local files, re-read whenever one of them changes on disk. */
let local: { version: number; store: ContentStore } | null = null;
function localStore(): ContentStore {
  const version = localContentVersion();
  if (!local || local.version !== version) local = { version, store: rowsStore(filesToRows(readLocalFiles())) };
  return local.store;
}

export type ContentSource = "supabase" | "local";

/**
 * Where this server reads the bank from. CONTENT_SOURCE=local|supabase forces one. Otherwise `npm run dev` reads the
 * local files when they're there (so unpushed edits show up, and dev works without Supabase), and production reads
 * Supabase.
 */
export function contentSource(): ContentSource | null {
  const forced = process.env.CONTENT_SOURCE;
  if (forced === "local") return hasLocalContent() ? "local" : null;
  if (forced === "supabase") return supabaseServer() ? "supabase" : null;
  if (process.env.NODE_ENV !== "production" && hasLocalContent()) return "local";
  if (supabaseServer()) return "supabase";
  return hasLocalContent() ? "local" : null;
}

/** Caches the skeleton, so every day shares one read of the questions. */
function cachedStore(base: ContentStore): ContentStore {
  let skeleton: { at: number; value: Promise<Skeleton> } | null = null;
  return {
    ...base,
    skeleton() {
      if (!skeleton || Date.now() - skeleton.at > CACHE_MS) {
        const value = base.skeleton();
        skeleton = { at: Date.now(), value };
        value.catch(() => (skeleton = null)); // never cache a failure
      }
      return skeleton.value;
    },
  };
}

let remote: ContentStore | null = null;

/** The store for this server: throws ContentUnavailableError when there's no bank to read. */
export function contentStore(): ContentStore {
  const source = contentSource();
  if (source === "local") return localStore();
  const db = supabaseServer();
  if (source !== "supabase" || !db) throw new ContentUnavailableError();
  remote ??= cachedStore(supabaseStore(db));
  return remote;
}

const days = new Map<string, { at: number; value: Promise<Prompt[]> }>();

/** A date's prompts with their answers, cached per date. Only for server code: these include every answer. */
export function dayPrompts(date: string): Promise<Prompt[]> {
  // Local files are already in memory and re-read when they change: no cache, so edits show up right away in dev.
  if (contentSource() === "local") return loadDay(localStore(), date);
  const hit = days.get(date);
  if (hit && Date.now() - hit.at <= CACHE_MS) return hit.value;
  const value = loadDay(contentStore(), date);
  days.delete(date);
  days.set(date, { at: Date.now(), value });
  value.catch(() => days.delete(date));
  // Map keeps insertion order: drop the oldest days beyond the limit.
  while (days.size > MAX_CACHED_DAYS) days.delete(days.keys().next().value as string);
  return value;
}
