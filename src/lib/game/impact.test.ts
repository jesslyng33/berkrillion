import { describe, expect, it } from "vitest";
import { IMPACT, impactFor, scaledImpact } from "./impact";
import { TIER_LIST } from "./resolver";

const SCORING = [10, 15, 30, 60, 85, 100];

describe("impact table", () => {
  it("has an entry for every tier", () => {
    for (const t of TIER_LIST) expect(IMPACT[t.pts]).toBeDefined();
  });

  it("never gets weaker as the tier rises", () => {
    for (let i = 1; i < SCORING.length; i++) {
      const lo = impactFor(SCORING[i - 1]);
      const hi = impactFor(SCORING[i]);
      expect(hi.shakePx).toBeGreaterThanOrEqual(lo.shakePx);
      expect(hi.shakeMs).toBeGreaterThanOrEqual(lo.shakeMs);
      expect(hi.blurPx).toBeGreaterThanOrEqual(lo.blurPx);
      expect(hi.particles).toBeGreaterThanOrEqual(lo.particles);
      expect(hi.flashOpacity).toBeGreaterThanOrEqual(lo.flashOpacity);
      expect(hi.zoomPunch).toBeGreaterThanOrEqual(lo.zoomPunch);
      expect(hi.climbMs).toBeGreaterThanOrEqual(lo.climbMs);
    }
  });

  it("makes a krillion the strongest and a deep cut darken the edges", () => {
    expect(impactFor(100).shakePx).toBeGreaterThan(impactFor(85).shakePx);
    expect(impactFor(85).vignette).toBeGreaterThan(0);
  });

  it("maps legacy tiers and falls back to plankton", () => {
    expect(impactFor(35)).toBe(IMPACT[30]);
    expect(impactFor(65)).toBe(IMPACT[60]);
    expect(impactFor(42)).toBe(IMPACT[10]);
  });

  it("strips motion under reduced motion, keeping a soft flash", () => {
    const r = scaledImpact(impactFor(100), true);
    expect(r.shakePx).toBe(0);
    expect(r.blurPx).toBe(0);
    expect(r.zoomPunch).toBe(0);
    expect(r.particles).toBe(0);
    expect(r.flashOpacity).toBeLessThanOrEqual(0.15);
    expect(r.vignette).toBeLessThanOrEqual(0.15);
    expect(r.flash).toBe(impactFor(100).flash);
  });

  it("returns a new object without touching the table", () => {
    const before = { ...IMPACT[100] };
    const r = scaledImpact(IMPACT[100], true);
    expect(r).not.toBe(IMPACT[100]);
    expect(IMPACT[100]).toEqual(before);
    expect(scaledImpact(IMPACT[100], false)).toEqual(IMPACT[100]);
  });
});
