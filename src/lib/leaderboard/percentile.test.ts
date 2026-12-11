import { describe, expect, it } from "vitest";
import { MIN_BOARD, standingFrom } from "./percentile";

describe("standingFrom", () => {
  it("returns null on a board too small to mean anything", () => {
    expect(standingFrom({ below: 1, equal: 1, total: MIN_BOARD - 1 })).toBeNull();
    expect(standingFrom({ below: 0, equal: 0, total: 0 })).toBeNull();
  });

  it("works out 'better than' with ties counting half", () => {
    // 100 players: 80 below, 1 equal (you) → better than 80.5% → top 20%
    const s = standingFrom({ below: 80, equal: 1, total: 100 });
    expect(s).toEqual({ betterThan: 80, topPct: 20, total: 100 });
  });

  it("puts the best score at top 1%, never top 0%", () => {
    expect(standingFrom({ below: 99, equal: 1, total: 100 })?.topPct).toBe(1);
    expect(standingFrom({ below: 9, equal: 1, total: 10 })?.topPct).toBe(10);
  });

  it("puts the worst score at top 100%", () => {
    expect(standingFrom({ below: 0, equal: 1, total: 50 })?.topPct).toBe(100);
  });

  it("counts a replay that isn't on the board yet as if it were added", () => {
    // equal 0: a replayer whose score nobody else has; 5 of 10 below
    const s = standingFrom({ below: 5, equal: 0, total: 10, includesYou: false });
    expect(s?.total).toBe(10);
    expect(s?.betterThan).toBe(Math.round((5 / 11) * 100));
  });

  it("clamps nonsense counts", () => {
    const s = standingFrom({ below: 20, equal: 5, total: 10 });
    expect(s?.topPct).toBeGreaterThanOrEqual(1);
    expect(s?.topPct).toBeLessThanOrEqual(100);
  });
});
