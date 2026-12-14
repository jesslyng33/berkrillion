import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildBank } from "@/data/bank";
import { addDays, LAUNCH_DATE } from "@/lib/daily/calendar";
import { promptsForDate } from "@/lib/daily/schedule";
import { HAS_CONTENT, localBank, localFiles } from "@/test/localBank";
import { writeContentFiles } from "../../../scripts/lib/dataFiles";
import { contentPaths, readLocalFiles } from "./localFiles";
import { contentHash, filesToRows, rowsToFiles } from "./rows";
import { dayIds, loadDay, rowsStore, type ContentStore } from "./store";
import type { ContentFiles } from "./types";

const empty = { academic: {}, bayarea: {}, clubs: {}, food: {}, greek: {}, location: {}, people: {} };

/** A tiny bank: two academic prompts (one unanswered), one club, one used greek prompt with a recorded day. */
const FIXTURE: ContentFiles = {
  upcoming: [
    { id: "academic-a", category: "academic", pack: "lore", text: "Name a major" },
    { id: "academic-b", category: "academic", pack: "lore", text: "Name a class" },
    { id: "clubs-a", category: "clubs", pack: "lore", text: "Name a club" },
  ],
  used: [{ id: "greek-a", category: "greek", pack: "lore", text: "Name a frat", usedOn: LAUNCH_DATE }],
  days: [{ date: LAUNCH_DATE, ids: ["greek-a"] }],
  answers: {
    upcoming: {
      ...empty,
      academic: { "academic-a": [{ name: "Physics", tier: "Plankton" }], "academic-b": [] },
      clubs: { "clubs-a": [{ name: "Cal Hiking", tier: "Rare", aliases: ["hiking club"] }] },
    },
    used: { ...empty, greek: { "greek-a": [{ name: "Pi Kappa Alpha", tier: "Schooler", aliases: ["pike"] }] } },
  },
};

/** Wraps a store to record which prompt ids had their answers fetched. */
function spying(store: ContentStore): { store: ContentStore; fetched: string[][] } {
  const fetched: string[][] = [];
  return { fetched, store: { ...store, answers: (ids) => (fetched.push([...ids]), store.answers(ids)) } };
}

describe("rows", () => {
  it("turn back into exactly the same files", () => {
    expect(rowsToFiles(filesToRows(FIXTURE))).toEqual(FIXTURE);
  });

  it("keep questions and answers apart, and count answers", () => {
    const rows = filesToRows(FIXTURE);
    expect(rows.prompts.find((r) => r.id === "academic-a")).toMatchObject({ bucket: "upcoming", position: 0, answer_count: 1 });
    expect(rows.prompts.find((r) => r.id === "academic-b")?.answer_count).toBe(0);
    expect(JSON.stringify(rows.prompts)).not.toContain("Physics");
  });

  it("change the bank's hash when any answer changes, and only that row's hash", () => {
    const before = filesToRows(FIXTURE);
    const edited: ContentFiles = {
      ...FIXTURE,
      answers: { ...FIXTURE.answers, upcoming: { ...FIXTURE.answers.upcoming, clubs: { "clubs-a": [{ name: "Cal Hiking", tier: "Deep Cut" }] } } },
    };
    const after = filesToRows(edited);
    expect(contentHash(after)).not.toBe(contentHash(before));
    const changed = after.answers.filter((r) => before.answers.find((b) => b.prompt_id === r.prompt_id)?.hash !== r.hash);
    expect(changed.map((r) => r.prompt_id)).toEqual(["clubs-a"]);
  });
});

describe("loadDay", () => {
  it("gives the same prompts as the full bank, fetching only that day's answers", async () => {
    const bank = buildBank(FIXTURE);
    const { store, fetched } = spying(rowsStore(filesToRows(FIXTURE)));
    for (let n = 1; n <= 4; n++) {
      const date = addDays(LAUNCH_DATE, n - 1);
      expect(await loadDay(store, date)).toEqual(promptsForDate(bank, date));
    }
    expect(fetched.every((ids) => ids.length <= 3)).toBe(true);
    expect(fetched.flat()).not.toContain("academic-b"); // no answers: the daily skips it
  });

  it("asks nothing before launch", async () => {
    expect(await loadDay(rowsStore(filesToRows(FIXTURE)), addDays(LAUNCH_DATE, -1))).toEqual([]);
  });
});

describe.skipIf(!HAS_CONTENT)("the real bank in rows", () => {
  it("rebuilds the files byte for byte (what `npm run content:pull` writes)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "berkrillion-content-"));
    // An empty file may have been written by hand as "{\n\n}"; the scripts write "{}". Same data.
    const canonical = (text: string) => (/^\{\s*\}\s*$/.test(text) ? "{}\n" : text);
    try {
      writeContentFiles(rowsToFiles(filesToRows(localFiles())), path.join(dir, "src/data"));
      for (const rel of contentPaths()) {
        const original = fs.readFileSync(path.join(process.cwd(), "src/data", rel), "utf8");
        expect(fs.readFileSync(path.join(dir, "src/data", rel), "utf8"), rel).toBe(canonical(original));
      }
      expect(readLocalFiles(dir)).toEqual(localFiles());
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("plans every day from launch through the queue exactly like the full bank, 7 answer rows a day", async () => {
    const bank = localBank();
    const { store, fetched } = spying(rowsStore(filesToRows(localFiles())));
    const skeleton = await store.skeleton();
    const horizon = bank.playedDays.length + Math.max(...["academic", "clubs", "people", "greek", "food", "location", "bayarea"].map((c) => bank.queuePrompts.filter((p) => p.category === c).length)) + 3;
    for (let n = 1; n <= horizon; n++) {
      const date = addDays(LAUNCH_DATE, n - 1);
      expect(dayIds(skeleton, date)).toEqual(promptsForDate(bank, date).map((p) => p.id));
    }
    for (const n of [1, 2, 5, horizon]) {
      const date = addDays(LAUNCH_DATE, n - 1);
      expect(await loadDay(store, date)).toEqual(promptsForDate(bank, date));
    }
    expect(fetched.every((ids) => ids.length === 7)).toBe(true);
  });
});
