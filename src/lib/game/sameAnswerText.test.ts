import { describe, expect, it } from "vitest";
import { sameAnswerText } from "./sameAnswerText";

describe("sameAnswerText", () => {
  it("says nobody else for zero", () => expect(sameAnswerText(0, true)).toBe("No one else has said this today. All yours."));
  it("uses the singular for one", () => expect(sameAnswerText(1, true)).toBe("1 other player said this too"));
  it("uses the plural and thousands separators", () => {
    expect(sameAnswerText(2, true)).toBe("2 other players said this too");
    expect(sameAnswerText(1234, true)).toBe("1,234 other players said this too");
  });
  it("shows nothing when the count is unknown or the answer didn't score", () => {
    expect(sameAnswerText(null, true)).toBeNull();
    expect(sameAnswerText(undefined, true)).toBeNull();
    expect(sameAnswerText(5, false)).toBeNull();
    expect(sameAnswerText(-1, true)).toBeNull();
    expect(sameAnswerText(Number.NaN, true)).toBeNull();
  });
});
