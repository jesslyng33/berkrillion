import { describe, expect, it } from "vitest";
import { answersAsCandidates, mergeCandidates, unscoredAnswers } from "./candidates";
import type { Candidate } from "./types";

const c = (name: string, ids: Candidate["ids"] = {}, aliases: string[] = []): Candidate => ({ name, aliases, ids, attrs: {} });

describe("mergeCandidates", () => {
  it("merges the same name from two sources", () => {
    expect(mergeCandidates([[c("Coit Tower", { osm: "n/1" })], [c("coit tower", { wikidata: "Q1" })]])).toEqual([
      { name: "Coit Tower", aliases: [], ids: { osm: "n/1", wikidata: "Q1" }, attrs: {} },
    ]);
  });

  it("merges different names that share a Wikidata or Wikipedia id, keeping the other name as an alias", () => {
    const out = mergeCandidates([
      [c("Fisherman's Wharf", { wikidata: "Q2" })],
      [c("Fisherman's Wharf, San Francisco", { wikidata: "Q2", wikipedia: "Fisherman's Wharf, San Francisco" })],
      [c("FiDi", { wikipedia: "Financial District, San Francisco" }), c("Financial District", { wikipedia: "Financial District, San Francisco" })],
    ]);
    expect(out.map((x) => [x.name, x.aliases])).toEqual([
      ["Fisherman's Wharf", ["Fisherman's Wharf, San Francisco"]],
      ["FiDi", ["Financial District"]],
    ]);
    expect(out[0].ids).toEqual({ wikidata: "Q2", wikipedia: "Fisherman's Wharf, San Francisco" });
  });

  it("keeps a defined id over an undefined one", () => {
    expect(mergeCandidates([[c("Jared Goff", { wikidata: "Q9" })], [c("Jared Goff", { wikidata: "Q9", wikipedia: "Jared Goff" })]])[0].ids).toEqual({
      wikidata: "Q9",
      wikipedia: "Jared Goff",
    });
  });
});

describe("unscoredAnswers", () => {
  it("turns answers no source found into candidates, keeping their Wikipedia article or (when vetted) guessing it", () => {
    const found: Candidate[] = [{ name: "Jason Kidd", aliases: [], ids: {}, attrs: {} }];
    const out = unscoredAnswers(
      [
        { name: "Jason Kidd", tier: "Plankton" },
        { name: "Tony Xu", tier: "Plankton", source: "https://en.wikipedia.org/wiki/Tony_Xu" },
        { name: "Ryan Petersen", tier: "Schooler", source: "https://flexport.com" },
      ],
      found,
      { guessTitles: true },
    );
    expect(out.map((c) => [c.name, c.ids.wikipedia])).toEqual([
      ["Tony Xu", "Tony Xu"],
      ["Ryan Petersen", "Ryan Petersen"],
    ]);
  });

  it("never guesses an article from a bare name unless asked (Michael Jordan would borrow the wrong fame)", () => {
    const out = unscoredAnswers([{ name: "Michael Jordan", tier: "Rare" }], []);
    expect(out[0].ids.wikipedia).toBeUndefined();
  });
});

describe("answersAsCandidates", () => {
  it("carries names, aliases and sources over but not tiers", () => {
    const out = answersAsCandidates([{ name: "Niah Goudar", tier: "Plankton", aliases: ["niah"], source: "https://bc.example/members" }]);
    expect(out).toEqual([{ name: "Niah Goudar", aliases: ["niah"], ids: {}, attrs: {}, sourceUrl: "https://bc.example/members" }]);
  });
});
