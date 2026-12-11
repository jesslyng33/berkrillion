import { describe, expect, it } from "vitest";
import { pagesByRequestedTitle, parseSitelinkCounts, titlesLinkingTo } from "./signals/wikifame";

describe("sitelinks", () => {
  it("counts language Wikipedias only", () => {
    const out = parseSitelinkCounts({
      entities: { Q1: { sitelinks: { enwiki: {}, frwiki: {}, commonswiki: {}, enwikiquote: {} } }, Q2: { sitelinks: {} } },
    });
    expect(out).toEqual({ Q1: 2, Q2: 0 });
  });
});

describe("article checks", () => {
  it("maps requested titles through normalization and redirects", () => {
    const out = pagesByRequestedTitle(
      {
        query: {
          normalized: [{ from: "george_dixon", to: "George dixon" }],
          redirects: [{ from: "George dixon", to: "George Dixon" }],
          pages: [{ title: "George Dixon", pageprops: { disambiguation: "" } }, { title: "Gone", missing: true }],
        },
      },
      ["george_dixon", "Gone"],
    );
    expect(Object.keys(out)).toEqual(["george_dixon"]);
    expect(out.george_dixon.pageprops?.disambiguation).toBe("");
  });

  it("keeps titles whose article links to a Berkeley page, across continuation responses", () => {
    const out = titlesLinkingTo(
      [
        { query: { redirects: [{ from: "Francisco elson", to: "Francisco Elson" }], pages: [{ title: "Francisco Elson" }, { title: "George Dixon" }] } },
        { query: { pages: [{ title: "Francisco Elson", links: [{ title: "California Golden Bears men's basketball" }] }] } },
      ],
      ["Francisco elson", "George Dixon"],
    );
    expect([...out]).toEqual(["Francisco elson"]);
  });
});
