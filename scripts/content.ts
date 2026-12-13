/**
 * Syncs the prompt bank between this machine and Supabase. The files (src/data/prompts, src/data/answers) are not in
 * git, because the repo is public; Supabase is where they live (supabase/migrations/004_content.sql).
 *
 *   npm run content:pull            download the bank into src/data (refuses to overwrite unpushed local edits)
 *   npm run content:push            upload local edits (validated first; refuses if someone else pushed since your
 *                                   last pull or push)
 *   add -- --force                  to skip those checks
 *   npm run content:status          what differs between here and Supabase
 *
 * Only rows whose content changed are uploaded, so a push takes as long as the edit, not the whole bank.
 */
import "../pipeline/env";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildBank } from "../src/data/bank";
import { hasLocalContent, readLocalFiles } from "../src/lib/content/localFiles";
import { contentHash, filesToRows, rowsToFiles, type AnswerRow, type ContentRows, type DayRow, type PromptRow } from "../src/lib/content/rows";
import { DATA, ROOT, writeContentFiles } from "./lib/dataFiles";

/** Remembers the bank's hash at this machine's last pull or push (gitignored). */
const SYNC_FILE = path.join(ROOT, ".content-sync.json");
const META_KEY = "content_hash";
const PAGE = 1000;
const BATCH = 300;

type Remote = { prompts: Map<string, string>; answers: Map<string, string>; days: Map<string, string>; hash: string | null };

function db(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (in .env.local).");
  return createClient(url, key, { auth: { persistSession: false } });
}

const lastSynced = (): string | null => (fs.existsSync(SYNC_FILE) ? ((JSON.parse(fs.readFileSync(SYNC_FILE, "utf8")) as { hash?: string }).hash ?? null) : null);
const saveSynced = (hash: string) => fs.writeFileSync(SYNC_FILE, `${JSON.stringify({ hash, at: new Date().toISOString() }, null, 2)}\n`);

async function selectAll<T>(client: SupabaseClient, table: string, columns: string, order: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(table).select(columns).order(order).range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}${error.code === "42P01" ? " (run supabase/migrations/004_content.sql first)" : ""}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

async function remoteHash(client: SupabaseClient): Promise<string | null> {
  const { data, error } = await client.from("content_meta").select("value").eq("key", META_KEY).maybeSingle();
  if (error) throw new Error(`Could not read content_meta: ${error.message}`);
  return (data?.value as string | undefined) ?? null;
}

async function readRemote(client: SupabaseClient): Promise<Remote> {
  const [prompts, answers, days, hash] = await Promise.all([
    selectAll<{ id: string; hash: string }>(client, "content_prompts", "id, hash", "id"),
    selectAll<{ prompt_id: string; hash: string }>(client, "content_answers", "prompt_id, hash", "prompt_id"),
    selectAll<{ date: string; hash: string }>(client, "content_days", "date, hash", "date"),
    remoteHash(client),
  ]);
  return {
    prompts: new Map(prompts.map((r) => [r.id, r.hash])),
    answers: new Map(answers.map((r) => [r.prompt_id, r.hash])),
    days: new Map(days.map((r) => [r.date, r.hash])),
    hash,
  };
}

function plan(local: ContentRows, remote: Remote) {
  const changed = <T>(rows: T[], key: (r: T) => string, hash: (r: T) => string, have: Map<string, string>) => rows.filter((r) => have.get(key(r)) !== hash(r));
  const gone = <T>(rows: T[], key: (r: T) => string, have: Map<string, string>) => {
    const keep = new Set(rows.map(key));
    return [...have.keys()].filter((k) => !keep.has(k));
  };
  return {
    prompts: changed(local.prompts, (r) => r.id, (r) => r.hash, remote.prompts),
    answers: changed(local.answers, (r) => r.prompt_id, (r) => r.hash, remote.answers),
    days: changed(local.days, (r) => r.date, (r) => r.hash, remote.days),
    deletePrompts: gone(local.prompts, (r) => r.id, remote.prompts),
    deleteAnswers: gone(local.answers, (r) => r.prompt_id, remote.answers),
    deleteDays: gone(local.days, (r) => r.date, remote.days),
  };
}

async function upsert(client: SupabaseClient, table: string, rows: object[], onConflict: string): Promise<void> {
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await client.from(table).upsert(rows.slice(i, i + BATCH).map((r) => ({ ...r, updated_at: now })), { onConflict });
    if (error) throw new Error(`Could not write ${table}: ${error.message}`);
  }
}

async function remove(client: SupabaseClient, table: string, column: string, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += BATCH) {
    const { error } = await client.from(table).delete().in(column, keys.slice(i, i + BATCH));
    if (error) throw new Error(`Could not delete from ${table}: ${error.message}`);
  }
}

function localRows(): { rows: ContentRows; hash: string } {
  const files = readLocalFiles();
  buildBank(files); // throws on bad data, before anything is uploaded
  const rows = filesToRows(files);
  return { rows, hash: contentHash(rows) };
}

async function push(force: boolean): Promise<void> {
  const client = db();
  const { rows, hash } = localRows();
  const remote = await readRemote(client);
  const synced = lastSynced();
  if (remote.hash === hash) return console.log("Supabase already has exactly these files. Nothing to push.");
  if (!force && remote.hash && remote.hash !== synced) {
    throw new Error("Someone pushed to Supabase since your last pull or push. Run `npm run content:pull` first (or push with -- --force to overwrite).");
  }
  const p = plan(rows, remote);
  // Questions first (answers reference them), stale answers out before their questions.
  await upsert(client, "content_prompts", p.prompts, "id");
  await upsert(client, "content_answers", p.answers, "prompt_id");
  await upsert(client, "content_days", p.days, "date");
  await remove(client, "content_answers", "prompt_id", p.deleteAnswers);
  await remove(client, "content_prompts", "id", p.deletePrompts);
  await remove(client, "content_days", "date", p.deleteDays);
  const { error } = await client.from("content_meta").upsert({ key: META_KEY, value: hash, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Could not write content_meta: ${error.message}`);
  saveSynced(hash);
  console.log(
    `Pushed: ${p.prompts.length} question(s), ${p.answers.length} answer list(s), ${p.days.length} day(s) changed; ` +
      `${p.deletePrompts.length + p.deleteAnswers.length + p.deleteDays.length} row(s) removed. Live on the site within 5 minutes.`,
  );
}

async function pull(force: boolean, outDir?: string): Promise<void> {
  const client = db();
  if (!outDir && !force && hasLocalContent() && lastSynced() !== localRows().hash) {
    throw new Error("You have local edits that aren't pushed. Run `npm run content:push` first (or pull with -- --force to discard them).");
  }
  const [prompts, answers, days, hash] = await Promise.all([
    selectAll<PromptRow>(client, "content_prompts", "*", "id"),
    selectAll<AnswerRow>(client, "content_answers", "*", "prompt_id"),
    selectAll<DayRow>(client, "content_days", "*", "date"),
    remoteHash(client),
  ]);
  if (!prompts.length) throw new Error("Supabase has no prompts yet. Push from a machine that has the files: `npm run content:push`.");
  writeContentFiles(rowsToFiles({ prompts, answers, days }), outDir);
  if (!outDir && hash) saveSynced(hash);
  console.log(`Pulled ${prompts.length} questions and ${answers.length} answer lists into ${path.relative(ROOT, outDir ?? DATA) || "."}.`);
}

async function status(): Promise<void> {
  const client = db();
  const { rows, hash } = localRows();
  const remote = await readRemote(client);
  const p = plan(rows, remote);
  console.log(`Local:    ${hash.slice(0, 12)}\nSupabase: ${remote.hash?.slice(0, 12) ?? "(empty)"}\nLast synced here: ${lastSynced()?.slice(0, 12) ?? "never"}`);
  console.log(`To push: ${p.prompts.length} question(s), ${p.answers.length} answer list(s), ${p.days.length} day(s); ${p.deletePrompts.length + p.deleteAnswers.length + p.deleteDays.length} to remove.`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const force = rest.includes("--force");
  const outAt = rest.indexOf("--out");
  const outDir = outAt >= 0 ? path.resolve(rest[outAt + 1] ?? "") : undefined;
  if (command === "push") return push(force);
  if (command === "pull") return pull(force, outDir);
  if (command === "status") return status();
  throw new Error("Usage: npm run content:pull | content:push | content:status  [-- --force] [-- --out <dir>]");
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
