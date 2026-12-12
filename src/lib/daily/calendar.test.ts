import { describe, expect, it } from "vitest";
import { dayNumber, LAUNCH_DATE, pacificDateKey } from "./calendar";

// 2026-12-12 00:00 PST is 08:00 UTC.
const pst = (iso: string) => new Date(iso);

describe("pacificDateKey", () => {
  it("is Day 1 on the eve of launch (no empty puzzle before launch)", () => {
    expect(pacificDateKey(pst("2026-12-12T06:48:00Z"))).toBe(LAUNCH_DATE); // Fri Dec 11, 10:48 PM PST
  });

  it("stays Day 1 through launch day and flips at the next Pacific midnight", () => {
    expect(pacificDateKey(pst("2026-12-13T07:59:00Z"))).toBe(LAUNCH_DATE); // Sat Dec 12, 11:59 PM PST
    const next = pacificDateKey(pst("2026-12-13T08:00:00Z")); // Sun Dec 13, 12:00 AM PST
    expect(next).toBe("2026-12-13");
    expect(dayNumber(next)).toBe(2);
  });

  it("launch day is Saturday, Dec 12", () => {
    expect(LAUNCH_DATE).toBe("2026-12-12");
    expect(dayNumber(LAUNCH_DATE)).toBe(1);
  });
});
