import { describe, expect, it } from "vitest";
import { BERKELEY_PROMPTS } from "@/data/bank";
import { matchLocal } from "./resolver";
import { judgeGuess } from "./judge";
import { suggest } from "./suggest";

const byId = Object.fromEntries(BERKELEY_PROMPTS.map((p) => [p.id, p]));

/** What happens to a typed answer: an instant match, a "did you mean", or a miss. */
function outcome(promptId: string, typed: string): string {
  const p = byId[promptId];
  if (!p) throw new Error(`unknown prompt ${promptId}`);
  const m = matchLocal(p, typed);
  if (m) return `match:${m.entity.name}`;
  const s = suggest(p, typed);
  return s ? `suggest:${s.entity.name}` : "miss";
}

describe("matching against the real dataset", () => {
  it("suggests the intended answer for realistic near-misses", () => {
    expect(outcome("food-berkeley-food-spot", "cheese bored pizza place")).toBe("suggest:Cheese Board Pizza");
    expect(outcome("location-berkeley-library-or-study-spot", "moffit lib")).toMatch(/^(match|suggest):Moffitt Library$/);
    expect(outcome("people-famous-berkeley-alum", "steve wosniac")).toMatch(/^(match|suggest):Steve Wozniak$/);
    expect(outcome("academic-berkeley-major", "molecular sell biollogy")).toMatch(/^(match|suggest):Molecular and Cell Biology$/);
    expect(outcome("bayarea-bart-stop-or-line", "downtown berk")).toBe("suggest:Downtown Berkeley");
  });

  it("catches one-letter typos of short nicknames, but only as a question and never for 3 letters", () => {
    const judge = (id: string, typed: string) => {
      const j = judgeGuess(byId[id], typed);
      return j.kind === "miss" ? "miss" : `${j.kind}:${j.entity.name}`;
    };
    expect(judge("greek-berkeley-frat-or-sorority", "pkie")).toBe("suggest:Pi Kappa Alpha");
    expect(judge("location-berkeley-building", "vlbs")).toBe("suggest:Valley Life Sciences Building");
    expect(judge("food-berkeley-dining-hall-or-grocery-store", "tjss")).toBe("suggest:Trader Joe's");
    expect(judge("greek-berkeley-frat-or-sorority", "dgg")).toBe("miss");
  });

  it("still matches exact answers and small typos instantly", () => {
    expect(outcome("academic-berkeley-cs-class", "61 a")).toBe("match:CS 61A");
    expect(outcome("people-cal-football-player", "aaron rogers")).toBe("match:Aaron Rodgers");
  });

  it("rarely suggests anything for answers from other categories", async () => {
    let tried = 0;
    let suggested = 0;
    for (const p of BERKELEY_PROMPTS) {
      // Yield between prompts: one long synchronous loop starves vitest's worker RPC ("Timeout calling onTaskUpdate").
      await new Promise((resolve) => setImmediate(resolve));
      for (const other of BERKELEY_PROMPTS) {
        if (other.category === p.category) continue;
        for (const e of other.entities.slice(0, 15)) {
          if (matchLocal(p, e.name)) continue;
          tried++;
          if (suggest(p, e.name)) suggested++;
        }
      }
    }
    expect(tried).toBeGreaterThan(1000);
    expect(suggested / tried).toBeLessThan(0.002);
  }, 600_000); // ~50k cross-category guesses: ~30s alone, minutes when every test file runs in parallel

  it("is fast enough to run on every guess", () => {
    // Build each prompt's index first (once per page load in the game); then time only the guesses.
    for (const p of BERKELEY_PROMPTS) suggest(p, "warm up");
    const t = performance.now();
    for (let i = 0; i < 500; i++) suggest(BERKELEY_PROMPTS[i % BERKELEY_PROMPTS.length], "some wrong guess");
    expect((performance.now() - t) / 500).toBeLessThan(2);
  });
});
