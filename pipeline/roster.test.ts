import { describe, expect, it } from "vitest";
import { cleanPeople, onPage, rosterPages, roleTier } from "./sources/roster";

describe("roster source", () => {
  it("picks roster pages on the org's own site only", () => {
    const pages = rosterPages("https://www.akpsi-berkeley.org", [
      { url: "https://akpsi-berkeley.org/members" },
      { url: "https://akpsi-berkeley.org/rush" },
      { url: "https://akpsi-berkeley.org/", title: "Home" },
      { url: "https://www.linkedin.com/company/akpsi-members" },
      { url: "https://akpsi-berkeley.org/exec-board#top" },
    ]);
    expect(pages).toEqual(["https://akpsi-berkeley.org/members", "https://akpsi-berkeley.org/exec-board"]);
  });

  it("keeps only real-looking full names, once", () => {
    const out = cleanPeople([
      { name: "Jane Doe", role: "President" },
      { name: "jane  doe", role: "" },
      { name: "Executive Board", role: "" },
      { name: "Madonna" },
      { name: "Contact us@club.org" },
      { name: "Ana María López" },
      { name: "ALPHA DELTA CHI BETA" },
    ]);
    expect(out.map((p) => p.name)).toEqual(["Jane Doe", "Ana María López"]);
  });

  it("tiers members by how commonly they'd be named: president most, plain members least", () => {
    expect(roleTier("President")).toBe("Plankton");
    expect(roleTier("Co-President")).toBe("Plankton");
    expect(roleTier("Vice President of Finance")).toBe("Schooler");
    expect(roleTier("VP External")).toBe("Schooler");
    expect(roleTier("Treasurer")).toBe("Schooler");
    expect(roleTier("Account Manager, Senior Analyst")).toBe("Rare");
    expect(roleTier("Active Member")).toBe("Deep Cut");
    expect(roleTier(undefined)).toBe("Deep Cut");
  });

  it("drops names the extractor invented: a name must be written on the page", () => {
    const page = "## Our Officers\n**Jane Doé** — President\nPriya  Raman, Treasurer";
    const out = onPage([{ name: "Jane Doe" }, { name: "Priya Raman" }, { name: "John Smith" }], page);
    expect(out.map((p) => p.name)).toEqual(["Jane Doe", "Priya Raman"]);
  });

  it("moves a quoted nickname out of the name", () => {
    expect(cleanPeople([{ name: "Ji Ye “Aster” Lee", role: "VP" }])).toEqual([{ name: "Ji Ye Lee", role: "VP", nickname: "Aster" }]);
  });
});
