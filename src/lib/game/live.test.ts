import { describe, expect, it } from "vitest";
import { HAS_CONTENT, localBank } from "@/test/localBank";
import { liveCheckOf, liveKey, livePts } from "./live";
import { expandWhere, labelFits, wikidataQuery } from "./wikidataQuery";
import type { Prompt } from "@/data/schema";

/** A minimal prompt to hang a live setting on. */
const localPrompt = (): Prompt => ({ id: "test-prompt", category: "food", pack: "eats", text: "Name a test spot", entities: [] }) as unknown as Prompt;

/** Categories of real places, people and things: each of their prompts must decide on a live check (or "live": false). */
const REAL_THING_CATEGORIES = new Set(["food", "location", "bayarea", "people"]);

describe.skipIf(!HAS_CONTENT)("live settings in prompts/*.json", () => {
  const ALL_PROMPTS = HAS_CONTENT ? localBank().allPrompts : [];
  const liveCheck = (id: string) => liveCheckOf(localBank().promptsById.get(id));
  const isLivePrompt = (id: string) => liveCheck(id) !== null;

  it("every food, location, Bay Area and people prompt decides on a live check", () => {
    const undecided = ALL_PROMPTS.filter((p) => REAL_THING_CATEGORIES.has(p.category) && p.live === undefined).map((p) => p.id);
    expect(undecided, `Add "live": {...} or "live": false to these prompts in src/data/prompts/upcoming.json`).toEqual([]);
  });

  it("every Wikidata condition uses only known shorthands and builds a query", () => {
    for (const p of ALL_PROMPTS) {
      if (p.live && p.live.source === "wikidata") {
        expect(() => wikidataQuery(p.live && p.live.source === "wikidata" ? p.live.where : "", ["Q1"]), p.id).not.toThrow();
      }
    }
  });

  it("treats \"live\": false and no setting as no live check", () => {
    expect(isLivePrompt("bayarea-bart-stop-or-line")).toBe(false); // "live": false
    expect(isLivePrompt("clubs-berkeley-tech-club")).toBe(false); // no setting
  });
});

describe("liveCheckOf and livePts", () => {
  const base = localPrompt();
  it("reads a prompt's setting, defaulting to 85 points", () => {
    const place = { ...base, live: { source: "google_places" as const, types: ["restaurant"], area: "downtown_berkeley" as const } };
    const broad = { ...base, live: { source: "google_places" as const, types: ["beach"], area: "bay_area" as const, pts: 60 as const } };
    const person = { ...base, live: { source: "wikidata" as const, where: "$alum" } };
    expect(liveCheckOf(place)).toMatchObject({ source: "google_places", area: "downtown_berkeley" });
    expect(livePts(liveCheckOf(place)!)).toBe(85);
    expect(livePts(liveCheckOf(broad)!)).toBe(60);
    expect(liveCheckOf(person)?.source).toBe("wikidata");
    expect(liveCheckOf({ ...base, live: false })).toBeNull();
  });
});

describe("liveKey", () => {
  it("saves a guess under its normalized words", () => {
    expect(liveKey("The Cheese Board!")).toBe(liveKey("cheese board"));
    expect(liveKey("  Dumplings   Family ")).toBe("dumplings family");
  });
});

describe("labelFits", () => {
  it("accepts a full name, a listed nickname, or one typo in a long name", () => {
    expect(labelFits("steve wozniak", ["Steve Wozniak"])).toBe(true);
    expect(labelFits("woz", ["Steve Wozniak", "Woz"])).toBe(true);
    expect(labelFits("steve wozniack", ["Steve Wozniak"])).toBe(true);
  });

  it("rejects part of a name or a short guess", () => {
    expect(labelFits("wozniak", ["Steve Wozniak"])).toBe(false);
    expect(labelFits("san", ["San Leandro"])).toBe(false);
    expect(labelFits("al", ["Al"])).toBe(false);
  });
});

describe("wikidataQuery", () => {
  it("asks only about the given ids, with shorthands filled in", () => {
    const q = wikidataQuery("$alum ?org wdt:P112 ?item .", ["Q483382", "Q56068"]);
    expect(q).toContain("VALUES ?item { wd:Q483382 wd:Q56068 }");
    expect(q).toContain("wdt:P69/wdt:P361* wd:Q168756");
    expect(q).not.toContain("$alum");
  });

  it("drops anything that isn't a Wikidata id, and rejects unknown shorthands", () => {
    expect(wikidataQuery("$human", ["Q1", "x } DELETE"])).toContain("VALUES ?item { wd:Q1 }");
    expect(() => wikidataQuery("$human", ["nope"])).toThrow();
    expect(() => expandWhere("$alumni")).toThrow(/unknown Wikidata shorthand/);
  });
});
