import { describe, expect, it } from "vitest";
import { isHiddenFromBoard, krillionCount, MAX_KRILLIONS_SHOWN } from "./fairPlay";

const round = (pts: number) => ({ pts });

describe("fair play", () => {
  it("counts 100-point (One in a Krillion) answers", () => {
    expect(krillionCount([round(100), round(85), round(100), round(0)])).toBe(2);
    expect(krillionCount([])).toBe(0);
  });

  it("shows climbs with up to two krillions", () => {
    expect(MAX_KRILLIONS_SHOWN).toBe(2);
    expect(isHiddenFromBoard([round(100), round(100), round(85), round(60)])).toBe(false);
  });

  it("hides climbs with three or more krillions", () => {
    expect(isHiddenFromBoard([round(100), round(100), round(100)])).toBe(true);
    expect(isHiddenFromBoard(Array.from({ length: 7 }, () => round(100)))).toBe(true);
  });

  it("hides climbs that score exactly 625", () => {
    expect(isHiddenFromBoard([round(85)], 625)).toBe(true);
    expect(isHiddenFromBoard([round(85)], 624)).toBe(false);
    expect(isHiddenFromBoard([round(85)], 626)).toBe(false);
    expect(isHiddenFromBoard([round(85)])).toBe(false);
  });

  it("treats missing or malformed answers as nothing to hide", () => {
    expect(isHiddenFromBoard(null)).toBe(false);
    expect(isHiddenFromBoard("oops")).toBe(false);
    expect(krillionCount([{ pts: "100" }, null, 7] as unknown[])).toBe(0);
  });
});
