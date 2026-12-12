import { describe, expect, it } from "vitest";
import { prettyName } from "./resolver";

describe("prettyName", () => {
  it("title-cases a lowercase guess", () => {
    expect(prettyName("dumplings family")).toBe("Dumplings Family");
    expect(prettyName("  in-n-out  ")).toBe("In-N-Out");
    expect(prettyName("mcdonald's")).toBe("Mcdonald's");
  });

  it("leaves mixed-case names from the list or a live source alone", () => {
    expect(prettyName("DiversaTech")).toBe("DiversaTech");
    expect(prettyName("Computer Science")).toBe("Computer Science");
    expect(prettyName("Haley Cope")).toBe("Haley Cope");
    expect(prettyName("BAMPFA")).toBe("BAMPFA");
  });
});
