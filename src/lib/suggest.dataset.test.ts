import { describe, expect, it } from "vitest";
import { BERKELEY_PROMPTS } from "@/data/berkeleyPrompts";
import { matchLocal } from "./resolver";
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
    expect(outcome("location-berkeley-library", "moffit lib")).toBe("suggest:Moffitt Library");
    expect(outcome("bayarea-bart-stop", "downtown berk")).toBe("suggest:Downtown Berkeley");
  });

  it("still matches exact answers and small typos instantly", () => {
    expect(outcome("academic-berkeley-cs-class", "61 a")).toBe("match:CS 61A");
    expect(outcome("people-cal-football-player", "aaron rogers")).toBe("match:Aaron Rodgers");
  });

  it("rarely suggests anything for answers from other categories", () => {
    let tried = 0;
    let suggested = 0;
    for (const p of BERKELEY_PROMPTS) {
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
  }, 60_000); // ~70k cross-category guesses

  it("is fast enough to run on every guess", () => {
    const t = performance.now();
    for (let i = 0; i < 500; i++) suggest(BERKELEY_PROMPTS[i % BERKELEY_PROMPTS.length], "some wrong guess");
    expect((performance.now() - t) / 500).toBeLessThan(2);
  });
});
