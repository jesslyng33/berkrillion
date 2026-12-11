import { describe, expect, it } from "vitest";
import { promptsForDate } from "@/lib/daily/schedule";
import { feetFor } from "@/lib/game/resolver";
import { cleanName, scoreRounds } from "./scoring";

const DATE = "2026-12-12";
const prompts = promptsForDate(DATE);
const blank = { answer: "", entityName: null };

describe("scoreRounds", () => {
  it("scores exact answers, accepted suggestions, typos and blanks like the leaderboard always has", () => {
    const [a, b, c] = prompts;
    const exact = a.entities[0];
    const picked = b.entities[b.entities.length - 1];
    const typo = c.entities[0].name.slice(0, -1) + "x";
    const rounds = [
      { answer: exact.name.toLowerCase(), entityName: null },
      { answer: "whatever they typed", entityName: picked.name },
      { answer: typo, entityName: null },
      blank,
      blank,
      blank,
      { answer: "zzzz not a real answer", entityName: null },
    ];
    const out = scoreRounds(DATE, rounds);
    expect(out.tiers).toEqual([exact.pts, picked.pts, 0, 0, 0, 0, 0]);
    expect(out.score).toBe(exact.pts + picked.pts);
    expect(out.feet).toBe(feetFor(out.score));
    expect(out.answers[0]).toMatchObject({ promptId: a.id, matched: exact.name, pts: exact.pts, via: "bank" });
    expect(out.answers[2]).toMatchObject({ promptId: c.id, matched: null, pts: 0, via: "none" });
  });

  it("ignores an entityName that isn't an answer to that prompt", () => {
    const out = scoreRounds(DATE, [{ answer: "", entityName: "Definitely Not Real" }, blank, blank, blank, blank, blank, blank]);
    expect(out.score).toBe(0);
  });
});

describe("cleanName", () => {
  it("trims, collapses spaces, strips invisible characters and caps the length", () => {
    expect(cleanName("  Oski ​  Bear  ")).toBe("Oski Bear");
    expect(cleanName("x".repeat(50))).toHaveLength(20);
    expect(cleanName("   ")).toBe("Anonymous Bear");
  });
});
