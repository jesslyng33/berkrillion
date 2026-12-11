/**
 * Alias upkeep for every answer file (src/data/answers/{upcoming,used}/<category>.json).
 *
 *   npm run aliases                       add every rule-based alias that's missing (src/lib/aliases.ts)
 *   npm run aliases:check                 list what's missing and exit 1 if anything is (tests do the same)
 *   npm run aliases -- --add <file.json>  merge hand-picked aliases: { "<prompt id>": { "<answer name>": ["alias", ...] } }
 *
 * Hand-picked aliases pass the same safety checks as rule-based ones: an alias that the matcher already
 * accepts, or that would also fit another answer to the same prompt, is skipped and reported.
 */
import { writePromptAnswers } from "../pipeline/answers-store";
import type { StoredAnswer } from "../pipeline/types";
import fs from "node:fs";
import { aliasAdditions } from "../src/lib/aliases";
import { BUCKETS, CATEGORIES, ROOT, loadAnswerFile, type AnswerFile, type LoadedAnswerFile } from "./lib/dataFiles";

type Curated = Record<string, Record<string, string[]>>;

interface Change {
  where: string;
  name: string;
  added: string[];
}

function readCurated(file: string): Curated {
  const raw: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${file}: expected { "<prompt id>": { "<answer name>": [aliases] } }`);
  for (const [id, byName] of Object.entries(raw)) {
    for (const [name, list] of Object.entries(byName as Record<string, unknown>)) {
      if (!Array.isArray(list) || !list.every((s) => typeof s === "string")) throw new Error(`${file}: "${id}" → "${name}" must be a list of strings`);
    }
  }
  return raw as Curated;
}

/** New file contents with aliases added; never mutates the input. */
function withAliases(loaded: LoadedAnswerFile, curated: Curated, changes: Change[], unmatched: Set<string>): AnswerFile {
  return Object.fromEntries(
    Object.entries(loaded.data).map(([promptId, answers]) => {
      const picks = curated[promptId] ?? {};
      const extra = new Map<number, string[]>();
      answers.forEach((a, i) => {
        const list = picks[String(a.name)];
        if (list) extra.set(i, list);
      });
      Object.keys(picks).forEach((n) => answers.some((a) => a.name === n) || unmatched.add(`${promptId} → ${n}`));
      const sources = answers.map((a) => ({ name: String(a.name), aliases: Array.isArray(a.aliases) ? (a.aliases as string[]) : [] }));
      const additions = aliasAdditions(promptId, sources, extra);
      const next = answers.map((a, i) => {
        if (!additions[i].length) return a;
        changes.push({ where: promptId, name: String(a.name), added: additions[i] });
        return { ...a, aliases: [...sources[i].aliases, ...additions[i]] };
      });
      return [promptId, next];
    }),
  );
}

function run(mode: "apply" | "check", curatedFile?: string): void {
  const curated = curatedFile ? readCurated(curatedFile) : {};
  const changes: Change[] = [];
  const unmatched = new Set<string>();
  const updates = BUCKETS.flatMap((bucket) =>
    CATEGORIES.map((category) => {
      const loaded = loadAnswerFile(bucket, category);
      const before = changes.length;
      const data = withAliases(loaded, curated, changes, unmatched);
      return { loaded, data, changed: changes.length > before };
    }),
  );

  const total = changes.reduce((n, c) => n + c.added.length, 0);
  for (const c of changes.slice(0, mode === "check" ? 40 : 15)) console.log(`  ${c.where} · ${c.name} → ${c.added.join(", ")}`);
  if (changes.length > 15) console.log(`  … and ${changes.length - 15} more answers`);
  if (unmatched.size) console.log(`\nNot found (check the prompt id and exact answer name):\n${[...unmatched].map((u) => `  ${u}`).join("\n")}`);

  if (mode === "check") {
    console.log(total ? `\n${total} alias(es) missing on ${changes.length} answer(s). Run: npm run aliases` : "All answers have their aliases.");
    process.exit(total ? 1 : 0);
  }
  // Writes go to answers/upcoming/ only, one prompt at a time through the pipeline's answer store: it skips prompts
  // in prompts/used.json, takes the file lock, and refuses if a prompt changed since it was read here.
  const skipped: string[] = [];
  for (const u of updates) {
    if (!u.changed || u.loaded.bucket !== "upcoming") continue;
    for (const [id, list] of Object.entries(u.data)) {
      const before = u.loaded.data[id];
      if (JSON.stringify(before) === JSON.stringify(list)) continue;
      const res = writePromptAnswers(ROOT, u.loaded.category, id, list as unknown as StoredAnswer[], before as unknown as StoredAnswer[]);
      if (res !== "written") skipped.push(`${id} (${res})`);
    }
  }
  if (skipped.length) console.log(`\nNot written, run again: ${skipped.join(", ")}`);
  console.log(total ? `\nAdded ${total} alias(es) to ${changes.length} answer(s).` : "Nothing to add: all answers have their aliases.");
}

const args = process.argv.slice(2);
const addAt = args.indexOf("--add");
run(args.includes("--check") ? "check" : "apply", addAt >= 0 ? args[addAt + 1] : undefined);
