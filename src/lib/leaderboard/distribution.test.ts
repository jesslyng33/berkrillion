import { describe, expect, it } from "vitest";
import { boardFor, BIN_PTS, histogram, MIN_REAL, simulatedScores, standingIn } from "./distribution";

describe("simulatedScores", () => {
  it("is the same for everyone on a date and different across dates", () => {
    expect(simulatedScores("2026-12-11")).toEqual(simulatedScores("2026-12-11"));
    expect(simulatedScores("2026-12-11")).not.toEqual(simulatedScores("2026-12-12"));
  });

  it("looks roughly normal and stays in range", () => {
    const s = simulatedScores("2026-12-11");
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    expect(mean).toBeGreaterThan(250);
    expect(mean).toBeLessThan(310);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...s)).toBeLessThanOrEqual(700);
    expect(s.every((v) => v % 5 === 0)).toBe(true);
  });
});

describe("boardFor", () => {
  it("fills a thin board with simulated players and says so", () => {
    const b = boardFor("2026-12-11", [300, 310]);
    expect(b.simulated).toBe(true);
    expect(b.real).toBe(2);
    expect(b.scores.length).toBeGreaterThan(100);
    expect(b.scores).toContain(310);
  });

  it("uses only real players once there are enough", () => {
    const real = Array.from({ length: MIN_REAL }, (_, i) => i * 5);
    const b = boardFor("2026-12-11", real);
    expect(b.simulated).toBe(false);
    expect(b.scores).toEqual(real);
  });
});

describe("standingIn", () => {
  it("ranks a score among the board", () => {
    const scores = Array.from({ length: 100 }, (_, i) => i); // 0..99
    expect(standingIn(scores, 80, true)?.topPct).toBe(20);
    expect(standingIn(scores, 1000, false)?.topPct).toBe(1);
  });
});

describe("histogram", () => {
  it("bins scores and marks the bin a score falls in", () => {
    const h = histogram([0, 10, 30, 30, 60], 30);
    expect(h.bins[0]).toMatchObject({ from: 0, to: BIN_PTS, count: 2 });
    expect(h.bins[1]).toMatchObject({ from: BIN_PTS, count: 2, mine: true });
    expect(h.bins.reduce((a, b) => a + b.count, 0)).toBe(5);
    expect(h.max).toBe(2);
  });

  it("always reaches past your own score", () => {
    const h = histogram([10, 20], 600);
    expect(h.bins[h.bins.length - 1].to).toBeGreaterThan(600);
    expect(h.bins.some((b) => b.mine)).toBe(true);
  });
});
