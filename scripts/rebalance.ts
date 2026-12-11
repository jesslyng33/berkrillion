/**
 * npm run tiers:rebalance [-- --dry]
 * Reshapes every upcoming prompt's answers to the owner's tier distribution (Plankton 25% · Schooler 35% · Rare 25% ·
 * Deep Cut 15%), keeping each answer's evidence order (current tier, then list order). Too Clever, One in a Krillion
 * and locked answers are untouched. Writes through pipeline/answers-store (re-read, one prompt at a time, locked).
 */
import fs from "node:fs";
import path from "node:path";
import { readUpcoming, writePromptAnswers } from "../pipeline/answers-store";
import { rebalanceAnswers } from "../pipeline/merge";

const ROOT = path.resolve(__dirname, "..");
const CATEGORIES = ["academic", "clubs", "people", "greek", "food", "location", "bayarea"];
const dry = process.argv.includes("--dry");

for (const category of CATEGORIES) {
  const file = path.join(ROOT, "src/data/answers/upcoming", `${category}.json`);
  const ids = Object.keys(JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>);
  for (const id of ids) {
    const before = readUpcoming(ROOT, category, id);
    if (!before?.length) continue;
    const after = rebalanceAnswers(before);
    const moved = after.filter((a, i) => a.tier !== before[i].tier).length;
    if (!moved) continue;
    const result = dry ? "dry" : writePromptAnswers(ROOT, category, id, after, before);
    const count = (t: string) => after.filter((a) => a.tier === t).length;
    console.log(`${id}: ${moved} moved → P${count("Plankton")} S${count("Schooler")} R${count("Rare")} DC${count("Deep Cut")} (${result})`);
  }
}
