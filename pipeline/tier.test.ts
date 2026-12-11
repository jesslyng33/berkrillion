import { describe, expect, it } from "vitest";
import { assignTiers, combine, percentiles, rebalance } from "./tier";
import type { Candidate, Scored } from "./types";

const cand = (name: string, signals: Record<string, number>): Candidate & { signals: Record<string, number> } => ({ name, aliases: [], ids: {}, attrs: {}, signals });
const scored = (n: number): Scored[] => Array.from({ length: n }, (_, i) => ({ ...cand(`c${i}`, {}), score: (n - i) / n }));

describe("percentiles", () => {
  it("ranks positive values and gives 0 to missing ones", () => {
    expect(percentiles([10, 0, 30, 20])).toEqual([1 / 3, 0, 1, 2 / 3]);
  });
  it("gives ties their average rank", () => {
    expect(percentiles([5, 5, 10])).toEqual([0.5, 0.5, 1]);
  });
});

describe("combine", () => {
  it("mixes signals of different scales by weight", () => {
    const out = combine([cand("a", { pageviews: 1_000_000, mentions: 1 }), cand("b", { pageviews: 10, mentions: 50 })], { pageviews: 0.5, mentions: 0.5 });
    expect(out[0].score).toBeCloseTo(out[1].score);
  });
  it("scores a candidate with no signals as 0", () => {
    expect(combine([cand("a", {}), cand("b", { mentions: 3 })], { mentions: 1 })[0].score).toBe(0);
  });
});

describe("assignTiers", () => {
  it("spreads the core pool by the distribution and makes the tail Deep Cut", () => {
    const tiers = assignTiers(scored(100), 60);
    const count = (t: string) => tiers.filter((x) => x === t).length;
    expect(count("Plankton")).toBe(15);
    expect(count("Schooler")).toBe(21);
    expect(count("Rare")).toBe(15);
    expect(count("Deep Cut")).toBe(49);
    expect(tiers[0]).toBe("Plankton");
    expect(tiers[99]).toBe("Deep Cut");
  });
  it("only lets a candidate backed by at least two signals be Plankton", () => {
    const s: Scored[] = [
      { ...cand("bot-traffic", { pageviews: 1_000_000, mentions: 0 }), score: 0.9 },
      { ...cand("real-star", { pageviews: 50_000, mentions: 12 }), score: 0.8 },
      ...scored(8).map((x) => ({ ...x, signals: { pageviews: 1, mentions: 1 }, score: x.score / 2 })),
    ];
    const tiers = assignTiers(s, 10);
    expect(tiers[0]).toBe("Schooler");
    expect(tiers[1]).toBe("Plankton");
  });

  it("never puts a no-signal candidate in the core", () => {
    const s = scored(5).map((x, i) => (i === 0 ? { ...x, score: 0 } : x));
    expect(assignTiers(s, 60)[0]).toBe("Deep Cut");
  });
});

describe("rebalance", () => {
  const count = (tiers: string[], t: string) => tiers.filter((x) => x === t).length;

  it("makes Deep Cut the smallest share of a long list", () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ tier: i < 5 ? "Plankton" : "Deep Cut", score: 0, order: i }));
    const tiers = rebalance(items);
    expect([count(tiers, "Plankton"), count(tiers, "Schooler"), count(tiers, "Rare"), count(tiers, "Deep Cut")]).toEqual([25, 35, 25, 15]);
  });

  it("keeps the evidence order: pinned/curated tier first, then score, then list order", () => {
    const tiers = rebalance([
      { tier: "Deep Cut", score: 0.1, order: 0 },
      { tier: "Plankton", score: 0, order: 1 },
      { tier: "Deep Cut", score: 0.9, order: 2 },
      { tier: "Schooler", score: 0, order: 3 },
    ]);
    expect(tiers).toEqual(["Deep Cut", "Plankton", "Rare", "Schooler"]);
  });
});
