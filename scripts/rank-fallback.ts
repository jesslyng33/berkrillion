/**
 * npm run tiers:fallback [-- --from 2 --to 7] [--dry]
 * Ranks the answers that have no fame signal, for the prompts of days --from..--to (default 2..7), with the rules in
 * pipeline/fallbackRank.ts. Never touches today's prompts (anything asked on Day 1 / today), locked answers, curated
 * tiers (Too Clever, One in a Krillion), tiers pinned in a spec, or answers with a real signal. Each prompt keeps its
 * tier counts. Writes through pipeline/answers-store (re-read, locked, one prompt at a time).
 */
import fs from "node:fs";
import path from "node:path";
import { readUpcoming, writePromptAnswers } from "../pipeline/answers-store";
import { dealTiers, fallbackScore, kindFor, norm, type FallbackContext, type RankableAnswer } from "../pipeline/fallbackRank";
import { addDays, LAUNCH_DATE, pacificDateKey } from "../src/lib/daily/calendar";
import { promptsForDate } from "../src/lib/daily/schedule";
import { buildBank } from "../src/data/bank";
import { readLocalFiles } from "../src/lib/content/localFiles";

const ROOT = path.resolve(__dirname, "..");
const AUTO = new Set(["Plankton", "Schooler", "Rare", "Deep Cut"]);

/** 2025-26 rosters, from calbears.com/sports/{mens,womens}-basketball/roster/2025-26 (players only). */
const CURRENT_CAL_BASKETBALL = [
  "Jovani Ruff", "John Camden", "Jorell Clark", "Dai Dai Ames", "Justin Pippen", "Dhiaukuei Manyiel Dut", "Luke Butler", "Nolan Dorsey", "Chris Bell", "Sammie Yeanay", "BJ Fisher", "Stephon Marbury II", "Rytis Petraitis", "Lee Dort",
  "Mjracle Sheppard", "Taylor Barnes", "Lola Donez", "Isis Johnson-Musah", "Naya Ojukwu", "Lulu Twidale", "Grace McCallop", "Gisella Maul", "Claudia Langarita", "Anastasia Drosouni", "Sakima Walker", "Sofia Bowes",
];

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isInteger(v) || v < 1) throw new Error(`--${name} must be a day number ≥ 1`);
  return v;
}

const readCategory = (category: string): Record<string, RankableAnswer[]> =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/answers/upcoming", `${category}.json`), "utf8"));

/** Club name → members listed for it, from the notes ("Org — role", "owner list: Org (Instagram)") of person prompts. */
function rosterSizes(): Map<string, number> {
  const members = new Map<string, Set<string>>();
  for (const category of ["clubs", "greek"]) {
    for (const [id, list] of Object.entries(readCategory(category))) {
      if (!/-person-/.test(id)) continue;
      for (const a of list) {
        const note = (a.note ?? "").replace(/^owner list:\s*/i, "");
        const org = note.split(/\s+[—–-]\s+/)[0].replace(/\s*\(.*?\)\s*/g, " ").trim();
        if (!org) continue;
        const key = norm(org);
        members.set(key, (members.get(key) ?? new Set()).add(norm(a.name)));
      }
    }
  }
  return new Map([...members].map(([k, v]) => [k, v.size]));
}

function specPins(): Map<string, Set<string>> {
  const pins = new Map<string, Set<string>>();
  const dir = path.join(ROOT, "pipeline/specs");
  for (const c of fs.readdirSync(dir)) {
    for (const f of fs.readdirSync(path.join(dir, c))) {
      const spec = JSON.parse(fs.readFileSync(path.join(dir, c, f), "utf8"));
      const set = pins.get(spec.prompt) ?? new Set<string>();
      for (const s of spec.sources ?? []) if (s.type === "list") for (const i of s.items ?? []) if (i.tier) set.add(norm(i.name));
      pins.set(spec.prompt, set);
    }
  }
  return pins;
}

const hasSignal = (a: { signals?: Record<string, number> }) => Object.values(a.signals ?? {}).some((v) => Number(v) > 0);

function main() {
  const from = arg("from", 2);
  const to = arg("to", 7);
  const dry = process.argv.includes("--dry");
  // Today's puzzle (and anything that repeats it) is frozen.
  const today = pacificDateKey();
  const bank = buildBank(readLocalFiles());
  const frozen = new Set([...promptsForDate(bank, LAUNCH_DATE), ...promptsForDate(bank, today)].map((p) => p.id));

  const majors = readCategory("academic")["academic-berkeley-major"] ?? [];
  const ctx: FallbackContext = {
    rosterSize: rosterSizes(),
    currentRoster: new Set(CURRENT_CAL_BASKETBALL.map(norm)),
    majorTier: new Map(majors.map((a) => [norm(a.name), a.tier])),
  };
  const pins = specPins();
  const seen = new Set<string>();

  for (let day = from; day <= to; day++) {
    for (const p of promptsForDate(bank, addDays(LAUNCH_DATE, day - 1))) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const kind = kindFor(p.id);
      if (frozen.has(p.id)) {
        console.log(`D${day} ${p.id}: skipped (today's prompt)`);
        continue;
      }
      if (!kind) continue;
      const before = readUpcoming(ROOT, p.category, p.id);
      if (!before) continue;
      const pinned = pins.get(p.id) ?? new Set<string>();
      const idx = before.map((a, i) => i).filter((i) => {
        const a = before[i];
        return AUTO.has(a.tier) && !a.locked && !hasSignal(a) && !pinned.has(norm(a.name));
      });
      if (idx.length < 5) continue;
      const pool = idx.map((i) => before[i] as RankableAnswer);
      const dealt = dealTiers(pool, (a) => fallbackScore(kind, a, ctx), p.id);
      const tierAt = new Map(idx.map((i, k) => [i, dealt[k]]));
      const after = before.map((a, i) => (tierAt.has(i) ? { ...a, tier: tierAt.get(i)! } : a));
      const moved = after.filter((a, i) => a.tier !== before[i].tier).length;
      const top = pool.filter((_, k) => dealt[k] === "Plankton").slice(0, 4).map((a) => a.name);
      const bottom = pool.filter((_, k) => dealt[k] === "Deep Cut").slice(0, 3).map((a) => a.name);
      const result = dry || !moved ? "dry" : writePromptAnswers(ROOT, p.category, p.id, after, before);
      console.log(`D${day} ${p.id} [${kind}]: ${pool.length} unranked, ${moved} moved (${result})\n    Plankton e.g. ${top.join(" · ")}\n    Deep Cut e.g. ${bottom.join(" · ")}`);
    }
  }
}

main();
