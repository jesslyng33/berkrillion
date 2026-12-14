import { describe, expect, it } from "vitest";
import { courseScore, dealTiers, facultyScore, fallbackScore, kindFor, norm } from "./fallbackRank";

describe("fallbackScore", () => {
  it("ranks presidents over officers over members over alumni pages", () => {
    const s = (note: string, source = "https://club.org/team") => fallbackScore("person-in-org", { name: "X", tier: "Rare", note, source });
    expect(s("VCG — President (2026–27)")).toBeGreaterThan(s("Codebase — VP of Finance"));
    expect(s("Codebase — VP of Finance")).toBeGreaterThan(s(""));
    expect(s("")).toBeGreaterThan(s("", "https://calkappasigma.org/lost-brothers"));
  });

  it("ranks intro lower-division courses over upper-division over graduate", () => {
    expect(courseScore("COMPSCI 61A")).toBeGreaterThan(courseScore("COMPSCI 161"));
    expect(courseScore("MATH 1A")).toBeGreaterThan(courseScore("JEWISH 100"));
    expect(courseScore("JEWISH 100")).toBeGreaterThan(courseScore("DEMOG 298"));
    expect(courseScore("POLSCI 290B")).toBe(1); // graduate, big department
    expect(courseScore("Physics for Future Presidents")).toBe(2);
  });

  it("puts current-roster players first and bare Wikidata entries last", () => {
    const ctx = { currentRoster: new Set([norm("Dai Dai Ames")]) };
    const s = (name: string, note?: string, source?: string) => fallbackScore("athlete", { name, tier: "Rare", note, source }, ctx);
    expect(s("Dai Dai Ames")).toBe(4);
    expect(s("Heather Petri", "4 Olympic medals incl. 2012 gold")).toBe(2);
    expect(s("Bob Washington", undefined, "https://www.wikidata.org/entity/Q1")).toBe(0);
  });

  it("orders faculty by the title in their profile URL", () => {
    expect(facultyScore("haas.berkeley.edu/faculty-type/lecturer")).toBeGreaterThan(facultyScore("haas.berkeley.edu/faculty-type/professor"));
    expect(facultyScore("haas.berkeley.edu/faculty-type/professor")).toBeGreaterThan(facultyScore("haas.berkeley.edu/faculty-type/assistant"));
    expect(facultyScore("haas.berkeley.edu/faculty-type/emeriti")).toBeLessThan(facultyScore("haas.berkeley.edu/faculty-type/assistant"));
  });

  it("scores clubs by roster size and a known acronym", () => {
    const ctx = { rosterSize: new Map([[norm("Big Club"), 63], [norm("Small Club"), 3]]) };
    const s = (name: string, aliases?: string[]) => fallbackScore("club-name", { name, tier: "Rare", aliases }, ctx);
    expect(s("Big Club")).toBeGreaterThan(s("Small Club", ["sc"]));
    expect(s("Small Club", ["sc"])).toBeGreaterThan(s("Small Club"));
  });

  it("keeps flagship clubs high even without a known roster", () => {
    const s = (name: string) => fallbackScore("club-name", { name, tier: "Rare" }, { rosterSize: new Map([[norm("Some Club"), 7]]) });
    expect(s("Engineers Without Borders")).toBeGreaterThan(s("Some Club"));
  });

  it("ranks popular minors high", () => {
    const s = (name: string) => fallbackScore("minor", { name, tier: "Rare" }, { majorTier: new Map() });
    expect(s("Cognitive Science")).toBeGreaterThan(s("Electronic Intelligent Systems"));
  });

  it("puts campus landmarks over the city's historic-building list", () => {
    const s = (source: string) => fallbackScore("landmark", { name: "X", tier: "Rare", source });
    expect(s("https://www.berkeley.edu/map")).toBeGreaterThan(s("https://en.wikipedia.org/wiki/List_of_Berkeley_landmarks"));
  });
});

describe("dealTiers", () => {
  const pool = [
    { name: "a", tier: "Deep Cut" },
    { name: "b", tier: "Plankton" },
    { name: "c", tier: "Rare" },
    { name: "d", tier: "Schooler" },
  ];
  const score: Record<string, number> = { a: 4, b: 1, c: 3, d: 2 };

  it("keeps the pool's tier counts and gives the most common tier to the highest score", () => {
    const out = dealTiers(pool, (x) => score[x.name], "seed");
    expect(out).toEqual(["Plankton", "Deep Cut", "Schooler", "Rare"]);
    expect([...out].sort()).toEqual(pool.map((p) => p.tier).sort());
  });

  it("is deterministic on ties", () => {
    const flat = (x: { name: string }) => (x.name ? 1 : 0);
    expect(dealTiers(pool, flat, "s")).toEqual(dealTiers(pool, flat, "s"));
  });

  it("refuses curated tiers", () => {
    expect(() => dealTiers([{ name: "x", tier: "Too Clever" }], () => 1, "s")).toThrow();
  });
});

describe("kindFor", () => {
  it("maps prompts to rules and leaves well-signalled prompts alone", () => {
    expect(kindFor("clubs-person-in-a-berkeley-consulting-club")).toBe("person-in-org");
    expect(kindFor("greek-person-in-dke-syz-plextech-or-big")).toBe("person-in-org");
    expect(kindFor("clubs-berkeley-tech-club")).toBe("club-name");
    expect(kindFor("academic-berkeley-cs-class")).toBe("course");
    expect(kindFor("academic-berkeley-haas-professor")).toBe("faculty");
    expect(kindFor("food-berkeley-restaurant")).toBeNull();
    expect(kindFor("academic-berkeley-professor")).toBeNull();
    expect(kindFor("academic-berkeley-cs-professor")).toBeNull();
  });
});
