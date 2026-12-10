/**
 * Prompt bank upkeep.
 *
 *   npm run prompts:status    which prompts go out on which day, what's used, what's missing answers
 *   npm run prompts:archive   move every day up to today from upcoming/ to used/ (questions + answers)
 *
 * Archiving is safe to run any time, any number of times: it checks that no day's prompts change.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LAUNCH_DATE, addDays, dayNumber, pacificDateKey } from "../src/lib/daily/calendar";
import { planDay, scheduleInputFrom, type ScheduleInput } from "../src/lib/daily/schedule";
import type { PlayedDay, Question, UsedQuestion } from "../src/data/schema";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "src/data");
const CATEGORIES = ["academic", "bayarea", "clubs", "food", "greek", "location", "people"] as const;
const LOOKAHEAD_DAYS = 60;

type Bucket = "upcoming" | "used";
type AnswerFile = Record<string, unknown[]>;

interface BankFiles {
  upcoming: Question[];
  used: UsedQuestion[];
  days: PlayedDay[];
  answers: Record<Bucket, Record<string, AnswerFile>>;
}

const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(DATA, rel), "utf8")) as T;

/** One item per line, matching how the data files are written by hand. */
const formatList = (items: readonly unknown[]): string =>
  items.length ? `[\n${items.map((x) => `  ${JSON.stringify(x)}`).join(",\n")}\n]\n` : "[]\n";

function formatAnswerFile(obj: AnswerFile): string {
  const entries = Object.entries(obj);
  if (!entries.length) return "{}\n";
  const body = entries.map(([id, arr]) =>
    arr.length ? `  ${JSON.stringify(id)}: [\n${arr.map((a) => `    ${JSON.stringify(a)}`).join(",\n")}\n  ]` : `  ${JSON.stringify(id)}: []`,
  );
  return `{\n${body.join(",\n")}\n}\n`;
}

function load(): BankFiles {
  const answers = { upcoming: {}, used: {} } as BankFiles["answers"];
  for (const bucket of ["upcoming", "used"] as const) {
    for (const c of CATEGORIES) answers[bucket][c] = readJson<AnswerFile>(`answers/${bucket}/${c}.json`);
  }
  return {
    upcoming: readJson<Question[]>("prompts/upcoming.json"),
    used: readJson<UsedQuestion[]>("prompts/used.json"),
    days: readJson<PlayedDay[]>("prompts/days.json"),
    answers,
  };
}

function save(bank: BankFiles): void {
  const write = (rel: string, text: string) => fs.writeFileSync(path.join(DATA, rel), text);
  write("prompts/upcoming.json", formatList(bank.upcoming));
  write("prompts/used.json", formatList(bank.used));
  write("prompts/days.json", formatList(bank.days));
  for (const bucket of ["upcoming", "used"] as const) {
    for (const c of CATEGORIES) write(`answers/${bucket}/${c}.json`, formatAnswerFile(bank.answers[bucket][c]));
  }
}

const answerCount = (bank: BankFiles, bucket: Bucket, q: Question): number => bank.answers[bucket][q.category]?.[q.id]?.length ?? 0;

function scheduleInput(bank: BankFiles): ScheduleInput {
  const usedPlayable = bank.used.filter((q) => answerCount(bank, "used", q) > 0);
  const queue = bank.upcoming.filter((q) => answerCount(bank, "upcoming", q) > 0);
  return scheduleInputFrom(bank.days, usedPlayable, queue);
}

const planAhead = (input: ScheduleInput, until: string): string[] => {
  const out: string[] = [];
  for (let d = LAUNCH_DATE; d <= until; d = addDays(d, 1)) out.push(`${d}:${planDay(d, input).join(",")}`);
  return out;
};

/** Moves one question (and its answers) from upcoming to used. Returns a new bank; never mutates. */
function moveToUsed(bank: BankFiles, id: string, date: string): BankFiles {
  const q = bank.upcoming.find((x) => x.id === id);
  if (!q) return bank; // already used (a replayed prompt)
  const { [id]: moved, ...restUpcoming } = bank.answers.upcoming[q.category];
  return {
    ...bank,
    upcoming: bank.upcoming.filter((x) => x.id !== id),
    used: [...bank.used, { ...q, usedOn: date }],
    answers: {
      upcoming: { ...bank.answers.upcoming, [q.category]: restUpcoming },
      used: { ...bank.answers.used, [q.category]: { ...bank.answers.used[q.category], [id]: moved ?? [] } },
    },
  };
}

function archive(today: string): void {
  const before = load();
  const horizon = addDays(today, LOOKAHEAD_DAYS);
  const expected = planAhead(scheduleInput(before), horizon);

  let bank = before;
  let date = before.days.length ? addDays(before.days.at(-1)!.date, 1) : LAUNCH_DATE;
  const archived: string[] = [];
  for (; date <= today; date = addDays(date, 1)) {
    const ids = planDay(date, scheduleInput(bank));
    if (!ids.length) throw new Error(`Nothing to ask on ${date}: the bank has no playable prompts.`);
    bank = ids.reduce((b, id) => moveToUsed(b, id, date), { ...bank, days: [...bank.days, { date, ids }] });
    archived.push(`  #${dayNumber(date)} ${date}: ${ids.join(", ")}`);
  }

  const after = planAhead(scheduleInput(bank), horizon);
  const drift = expected.findIndex((line, i) => line !== after[i]);
  if (drift !== -1) throw new Error(`Archiving would change a day's prompts (${expected[drift]} → ${after[drift]}). Nothing was written.`);

  if (!archived.length) {
    console.log(`Up to date: every day through ${today} is already archived.`);
    return;
  }
  save(bank);
  console.log(`Archived ${archived.length} day(s) into prompts/used.json and answers/used/:\n${archived.join("\n")}`);
}

function status(today: string): void {
  const bank = load();
  const input = scheduleInput(bank);
  const text = new Map([...bank.used, ...bank.upcoming].map((q) => [q.id, q.text]));
  const queued = new Set(Object.values(input.queues).flat());
  const lengths = Object.entries(input.queues).map(([c, q]) => `${c} ${q?.length ?? 0}`);
  const freshDays = Math.max(0, ...Object.values(input.queues).map((q) => q?.length ?? 0));
  console.log(`Used: ${bank.used.length} prompts over ${bank.days.length} day(s). Upcoming: ${bank.upcoming.length} (${queued.size} with answers).`);
  console.log(`Fresh prompts left per category: ${lengths.join(", ")}. A category that runs out starts over (↻).\n`);
  const start = bank.days.length ? addDays(bank.days.at(-1)!.date, 1) : LAUNCH_DATE;
  for (let i = 0, d = start; i < Math.max(freshDays, 1); i++, d = addDays(d, 1)) {
    const tag = d < today ? "past, not archived" : d === today ? "today" : "";
    console.log(`#${dayNumber(d)} ${d}${tag ? ` (${tag})` : ""}`);
    for (const id of planDay(d, input)) console.log(`   ${queued.has(id) ? " " : "↻"} ${text.get(id)}`);
  }
  const waiting = bank.upcoming.filter((q) => answerCount(bank, "upcoming", q) === 0);
  if (waiting.length) console.log(`\nSkipped until they get answers:\n${waiting.map((q) => `   - ${q.text}`).join("\n")}`);
}

const [cmd = "status", dateArg] = process.argv.slice(2);
const today = dateArg ?? pacificDateKey();
if (cmd === "archive") archive(today);
else if (cmd === "status") status(today);
else {
  console.error(`Unknown command "${cmd}". Use: status | archive [YYYY-MM-DD]`);
  process.exit(1);
}
