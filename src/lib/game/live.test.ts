import { describe, expect, it } from "vitest";
import { isLivePrompt, liveKey, liveSource } from "./live";
import { peopleQuery, personFits } from "./people";

describe("liveSource", () => {
  it("sends place prompts to Google, people prompts to Wikidata, and nothing else anywhere", () => {
    expect(liveSource("food-berkeley-restaurant")).toBe("google_places");
    expect(liveSource("people-berkeley-founder")).toBe("wikidata");
    expect(liveSource("academic-berkeley-cs-professor")).toBe("wikidata");
    expect(liveSource("clubs-berkeley-tech-club")).toBeNull();
    expect(isLivePrompt("clubs-person-in-a-berkeley-consulting-club")).toBe(false);
  });
});

describe("liveKey", () => {
  it("saves a guess under its normalized words", () => {
    expect(liveKey("The Cheese Board!")).toBe(liveKey("cheese board"));
    expect(liveKey("  Dumplings   Family ")).toBe("dumplings family");
  });
});

describe("personFits", () => {
  it("accepts a full name, a listed nickname, or one typo in a long name", () => {
    expect(personFits("steve wozniak", ["Steve Wozniak", "Steve Wozniak"])).toBe(true);
    expect(personFits("woz", ["Steve Wozniak", "Woz"])).toBe(true);
    expect(personFits("steve wozniack", ["Steve Wozniak"])).toBe(true);
  });

  it("rejects a last name alone, a partial name, or a short guess", () => {
    expect(personFits("wozniak", ["Steve Wozniak"])).toBe(false);
    expect(personFits("steve", ["Steve Wozniak"])).toBe(false);
    expect(personFits("al", ["Al"])).toBe(false);
  });
});

describe("peopleQuery", () => {
  it("asks only about the given Wikidata ids, with the prompt's Berkeley link", () => {
    const q = peopleQuery("people-cal-football-player", ["Q302581", "Q221341"]);
    expect(q).toContain("VALUES ?item { wd:Q302581 wd:Q221341 }");
    expect(q).toContain("wdt:P54 wd:Q3650742");
  });

  it("drops anything that isn't a Wikidata id, and refuses non-people prompts", () => {
    expect(peopleQuery("people-famous-berkeley-alum", ["Q1", "x } DELETE"])).toContain("VALUES ?item { wd:Q1 }");
    expect(() => peopleQuery("people-famous-berkeley-alum", ["nope"])).toThrow();
    expect(() => peopleQuery("food-berkeley-restaurant", ["Q1"])).toThrow();
  });
});
