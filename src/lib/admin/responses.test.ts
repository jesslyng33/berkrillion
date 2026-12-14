import { describe, expect, it } from "vitest";
import { summarizeResponses, type ResponseEntry } from "./responses";

const prompts = [
  { id: "food-1", text: "Name a test place", category: "food" },
  { id: "people-1", text: "Name a test person", category: "people" },
];

const entry = (playerId: string, name: string, answers: ResponseEntry["answers"]): ResponseEntry => ({ playerId, name, answers });
const ans = (promptId: string, typed: string, matched: string | null, pts: number) => ({
  promptId,
  typed,
  matched,
  pts,
  via: matched ? "bank" : "none",
});

describe("summarizeResponses", () => {
  it("gives every prompt of the day a section, in day order, even with no responses", () => {
    const out = summarizeResponses(prompts, []);
    expect(out.map((p) => [p.promptId, p.total])).toEqual([
      ["food-1", 0],
      ["people-1", 0],
    ]);
  });

  it("counts answers that scored, most common first, and lists every response", () => {
    const out = summarizeResponses(prompts, [
      entry("a", "Ann", [ans("food-1", "alpha", "Alpha Place", 40)]),
      entry("b", "Bo", [ans("food-1", "Alpha", "Alpha Place", 40)]),
      entry("c", "Cy", [ans("food-1", "beta", "Beta Place", 70)]),
    ]);
    const food = out[0];
    expect(food.total).toBe(3);
    expect(food.matchedCount).toBe(3);
    expect(food.averagePts).toBe(50);
    expect(food.counted).toEqual([
      { name: "Alpha Place", count: 2, pts: 40 },
      { name: "Beta Place", count: 1, pts: 70 },
    ]);
    expect(food.responses.map((r) => r.name)).toEqual(["Ann", "Bo", "Cy"]);
  });

  it("groups misses by what was typed, ignoring case and extra spaces", () => {
    const out = summarizeResponses(prompts, [
      entry("a", "Ann", [ans("people-1", "Zed  Person", null, 0)]),
      entry("b", "Bo", [ans("people-1", "zed person", null, 0)]),
      entry("c", "Cy", [ans("people-1", "  ", null, 0)]),
    ]);
    expect(out[1].matchedCount).toBe(0);
    expect(out[1].unmatched).toEqual([
      { typed: "Zed Person", count: 2 },
      { typed: "(blank)", count: 1 },
    ]);
  });

  it("keeps answers to prompts it wasn't told about, under their id", () => {
    const out = summarizeResponses([], [entry("a", "Ann", [ans("misc-9", "x", null, 0)])]);
    expect(out.map((p) => [p.promptId, p.text, p.total])).toEqual([["misc-9", "misc-9", 1]]);
  });
});
