import { describe, expect, it } from "vitest";
import { promptsForDate } from "@/lib/daily/schedule";
import { HAS_CONTENT, localBank } from "@/test/localBank";
import { feetFor } from "@/lib/game/resolver";
import { LIVE_PTS } from "@/lib/game/live";
import { cleanName, liveApprovalKey, liveLookups, scoreRounds } from "./scoring";

const DATE = "2026-12-12";
const prompts = HAS_CONTENT ? promptsForDate(localBank(), DATE) : [];
const blank = { answer: "", entityName: null };

describe.skipIf(!HAS_CONTENT)("scoreRounds", () => {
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
    const out = scoreRounds(prompts, rounds);
    expect(out.tiers).toEqual([exact.pts, picked.pts, 0, 0, 0, 0, 0]);
    expect(out.score).toBe(exact.pts + picked.pts);
    expect(out.feet).toBe(feetFor(out.score));
    expect(out.answers[0]).toMatchObject({ promptId: a.id, matched: exact.name, pts: exact.pts, via: "bank" });
    expect(out.answers[2]).toMatchObject({ promptId: c.id, matched: null, pts: 0, via: "none" });
  });

  it("ignores an entityName that isn't an answer to that prompt", () => {
    const out = scoreRounds(prompts, [{ answer: "", entityName: "Definitely Not Real" }, blank, blank, blank, blank, blank, blank]);
    expect(out.score).toBe(0);
  });
});

describe.skipIf(!HAS_CONTENT)("live check approvals", () => {
  // No real prompt has a live check right now (every answer is on its list), so give the food prompt one.
  const i = prompts.findIndex((p) => p.category === "food");
  const livePrompts = prompts.map((p, j) => (j === i ? { ...p, entities: p.entities.filter((e) => !/dumpling/i.test(e.name)), live: { source: "google_places" as const, types: ["restaurant"], area: "berkeley" as const } } : p));
  const place = livePrompts[i];
  const rounds = prompts.map((_, j) => (j === i ? { answer: "Dumplings Family", entityName: "Dumplings Family" } : blank));

  it("asks for approval only for off-list guesses on place prompts", () => {
    expect(i).toBeGreaterThanOrEqual(0);
    expect(liveLookups(livePrompts, rounds)).toEqual([{ promptId: place.id, answerKey: "dumplings family" }]);
    const onList = prompts.map((_, j) => (j === i ? { answer: place.entities[0].name, entityName: null } : blank));
    expect(liveLookups(livePrompts, onList)).toEqual([]);
  });

  it("scores a confirmed place as a deep cut, keeping only the player's words", () => {
    expect(scoreRounds(livePrompts, rounds).score).toBe(0);
    const approved = new Map([[liveApprovalKey(place.id, "dumplings family"), { entityName: null }]]);
    const out = scoreRounds(livePrompts, rounds, approved);
    expect(out.score).toBe(LIVE_PTS);
    expect(out.answers[i]).toMatchObject({ matched: "Dumplings Family", pts: LIVE_PTS, via: "live" });
  });

  it("still scores as a deep cut when the live source stored its own name", () => {
    const approved = new Map([[liveApprovalKey(place.id, "dumplings family"), { entityName: "Dumpling Family" }]]);
    const out = scoreRounds(livePrompts, rounds, approved);
    expect(out.answers[i]).toMatchObject({ matched: "Dumplings Family", pts: LIVE_PTS, via: "live" });
  });

  it("scores Google's place as the listed answer when it's already on the list", () => {
    const listed = place.entities[0];
    const approved = new Map([[liveApprovalKey(place.id, "Dumplings Family"), { entityName: listed.name }]]);
    const out = scoreRounds(livePrompts, rounds, approved);
    expect(out.answers[i]).toMatchObject({ matched: listed.name, pts: listed.pts, via: "bank" });
  });
});

describe("cleanName", () => {
  it("trims, collapses spaces, strips invisible characters and caps the length", () => {
    expect(cleanName("  Oski ​  Bear  ")).toBe("Oski Bear");
    expect(cleanName("x".repeat(50))).toHaveLength(20);
    expect(cleanName("   ")).toBe("Anonymous Bear");
  });
});
