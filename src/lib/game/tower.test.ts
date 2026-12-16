import { describe, expect, it } from "vitest";
import { feetFor, FEET_PER_POINT, TOWER_FT } from "./resolver";

describe("the 407 ft climb", () => {
  it("is 407 ft tall at 0.8 ft per point", () => {
    expect(TOWER_FT).toBe(407);
    expect(FEET_PER_POINT).toBe(0.8);
  });
  it("no longer tops out at the old 307 ft", () => {
    expect(feetFor(384)).toBe(307);
    expect(feetFor(450)).toBe(360);
  });
  it("reaches the top at about 509 points and caps there", () => {
    expect(feetFor(508)).toBeLessThan(TOWER_FT);
    expect(feetFor(509)).toBe(TOWER_FT);
    expect(feetFor(700)).toBe(TOWER_FT);
  });
  it("never goes below zero", () => expect(feetFor(0)).toBe(0));
});
