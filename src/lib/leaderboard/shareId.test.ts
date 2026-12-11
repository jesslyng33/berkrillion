import { describe, expect, it } from "vitest";
import { isShareId, newShareId, SHARE_ID_LENGTH } from "./shareId";

describe("share ids", () => {
  it("are 8 lowercase letters and digits", () => {
    for (let i = 0; i < 200; i++) {
      const id = newShareId();
      expect(id).toHaveLength(SHARE_ID_LENGTH);
      expect(isShareId(id)).toBe(true);
    }
  });

  it("don't repeat", () => {
    const ids = new Set(Array.from({ length: 2000 }, newShareId));
    expect(ids.size).toBe(2000);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "ABCDEFGH", "abc", "abcdefghi", "abcd-fgh", "../etc12", null, undefined, 12345678]) {
      expect(isShareId(bad)).toBe(false);
    }
  });
});
