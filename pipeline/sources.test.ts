import { describe, expect, it } from "vitest";
import { countMentions } from "./signals/mentions";
import { mergePageviewResponses, parsePageviews } from "./signals/pageviews";
import { parseRidership } from "./sources/bart";
import { extractItems, htmlToText } from "./sources/page";
import { atPath, listSource, parseJsonItems, titleToName } from "./sources/structured";
import { buildQuery, parseOverpass } from "./sources/overpass";
import { parseSparql } from "./sources/wikidata";
import { norm } from "./text";
import type { Candidate } from "./types";

describe("overpass", () => {
  it("queries by area id, not by name", () => {
    expect(buildQuery(2833528, ['["shop"="coffee"]'])).toContain("area(id:3602833528)");
    expect(buildQuery({ areaRelation: 2833528 }, ['["shop"="coffee"]'])).toContain("area(id:3602833528)");
    expect(buildQuery({ areaWay: 25599985 }, ['["building"]'])).toContain("area(id:2425599985)");
  });

  it("keeps named places, merges chains and reads aliases and wiki tags", () => {
    const out = parseOverpass({
      elements: [
        { type: "node", id: 1, tags: { name: "Peet's Coffee", amenity: "cafe", "brand:wikidata": "Q1", "brand:wikipedia": "en:Peet's Coffee" } },
        { type: "node", id: 2, tags: { name: "Peet's Coffee", amenity: "cafe", opening_hours: "x" } },
        { type: "way", id: 3, tags: { name: "Caffe Strada", alt_name: "Strada", amenity: "cafe" } },
        { type: "node", id: 4, tags: { amenity: "cafe" } },
      ],
    });
    expect(out.map((c) => c.name)).toEqual(["Peet's Coffee", "Caffe Strada"]);
    expect(out[0]).toMatchObject({ attrs: { locations: 2 }, ids: { wikidata: "Q1", wikipedia: "Peet's Coffee" } });
    expect(out[1].aliases).toEqual(["Strada"]);
  });
});

describe("wikidata", () => {
  it("groups rows by item, collects aliases, skips unlabeled items", () => {
    const row = (item: string, label: string, extra: Record<string, string> = {}) => ({
      item: { value: `http://www.wikidata.org/entity/${item}` },
      itemLabel: { value: label },
      ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { value: v }])),
    });
    const out = parseSparql({
      results: {
        bindings: [
          row("Q10", "Marshawn Lynch", { article: "https://en.wikipedia.org/wiki/Marshawn_Lynch", alias: "Beast Mode" }),
          row("Q10", "Marshawn Lynch", { alias: "Skittles" }),
          row("Q11", "Q11"),
        ],
      },
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "Marshawn Lynch", aliases: ["Beast Mode", "Skittles"], ids: { wikidata: "Q10", wikipedia: "Marshawn Lynch" } });
  });
});

describe("bart ridership", () => {
  it("reads exits per station from the Grand Total row", () => {
    const rows = [
      [null, "Total Trip OD"],
      [null, "Exit Station Two-Letter Code", "BK", "EM", "XX"],
      [null, "BK", 1, 2, 3],
      [null, "Grand Total", 211318, 415995, 7],
    ];
    expect(parseRidership(rows)).toEqual({ DBRK: 211318, EMBR: 415995 });
  });
});

describe("pageviews", () => {
  it("uses the median day, follows normalization and redirects", () => {
    const out = parsePageviews(
      {
        query: {
          normalized: [{ from: "cal football", to: "Cal football" }],
          redirects: [{ from: "Cal football", to: "California Golden Bears football" }],
          pages: [{ title: "California Golden Bears football", pageviews: { a: 10, b: 1000, c: 20 } }],
        },
      },
      ["cal football", "Missing Page"],
    );
    expect(out).toEqual({ "cal football": 20 * 365 });
  });
});

describe("pageviews continuation", () => {
  it("merges views spread across continued responses (pvipcontinue)", () => {
    const merged = mergePageviewResponses([
      { query: { pages: [{ title: "Jared Goff" }, { title: "Aaron Rodgers", pageviews: { a: 5, b: 7, c: 9 } }] } },
      { query: { pages: [{ title: "Jared Goff", pageviews: { a: 100, b: 200, c: 300 } }, { title: "Aaron Rodgers" }] } },
    ]);
    expect(parsePageviews(merged, ["Jared Goff", "Aaron Rodgers"])).toEqual({ "Jared Goff": 200 * 365, "Aaron Rodgers": 7 * 365 });
  });
});

describe("firecrawl item extraction", () => {
  it("pulls one candidate per pattern match, deduped", () => {
    const md = "## Team\n- **Ada Lovelace** — President\n- **Alan Turing** — VP\n- **Ada Lovelace** — again";
    expect(extractItems(md, "^- \\*\\*([^*]+)\\*\\*", "https://x").map((c) => c.name)).toEqual(["Ada Lovelace", "Alan Turing"]);
  });
});

describe("page source", () => {
  it("turns HTML into one line per block so per-line patterns work", () => {
    const html = "<ul><li><a href=x>Cal Hacks</a> &amp; friends</li><li>ML@B</li></ul><script>junk()</script>";
    expect(htmlToText(html).split("\n")).toEqual(["Cal Hacks", "& friends", "ML@B"]);
  });
  it("reads an optional alias from capture group 2", () => {
    expect(extractItems("Berkeley Consulting (BC)\nCodebase", "^(.+?)(?: \\((.+)\\))?$", "u")).toMatchObject([
      { name: "Berkeley Consulting", aliases: ["BC"] },
      { name: "Codebase", aliases: [] },
    ]);
  });
});

describe("json, wikipedia-category and list sources", () => {
  it("follows dotted paths and maps name/alias fields", () => {
    const json = { data: { courses: [{ title: "Pokémon DeCal", short: { code: "POKE" } }, { title: "" }] } };
    expect(atPath(json, "data.courses.0.short.code")).toBe("POKE");
    expect(parseJsonItems(json, "data.courses", "title", ["short.code"], "u")).toMatchObject([{ name: "Pokémon DeCal", aliases: ["POKE"] }]);
  });
  it("strips disambiguation from Wikipedia titles", () => {
    expect(titleToName("Joe Cooper (kicker)")).toBe("Joe Cooper");
    expect(titleToName("Memorial Stadium")).toBe("Memorial Stadium");
    expect(titleToName("Nob Hill, San Francisco")).toBe("Nob Hill");
    expect(titleToName("Ingleside, San Francisco, California")).toBe("Ingleside");
    expect(titleToName("Berkeley, California")).toBe("Berkeley");
  });
  it("keeps hand-curated list items with their sources", () => {
    expect(listSource([{ name: "hella", aliases: ["hecka"], source: "https://x" }])[0]).toMatchObject({ name: "hella", aliases: ["hecka"], sourceUrl: "https://x" });
  });
});

describe("mentions", () => {
  const c = (name: string, aliases: string[] = []): Candidate => ({ name, aliases, ids: {}, attrs: {} });
  // Explicit word list so tests don't depend on the machine's dictionary.
  const COMMON = new Set(["tower", "delta", "gather", "bloom", "shattuck", "durant", "aka"]);
  const filler = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag} ${i}`);

  it("counts documents mentioning a name or alias, once per document", () => {
    const docs = ["we studied at caffe strada all night", "strada again then cheese board", ...filler(1000, "note")].map(norm);
    const { counts } = countMentions([c("Caffe Strada", ["strada"]), c("Cheese Board Pizza", ["cheese board"])], docs, COMMON);
    expect(counts).toEqual([2, 1]);
  });

  it("never counts a one-word common word or street name, even as an answer's own name", () => {
    const docs = ["dinner at gather", "the shattuck apartments are nice", "walked down shattuck", "the durant has a pool", ...filler(500, "x")].map(norm);
    const { counts, ignored } = countMentions([c("Gather"), c("The Shattuck"), c("The Durant")], docs, COMMON);
    expect(counts).toEqual([0, 0, 0]);
    expect(ignored).toEqual(["durant", "gather", "shattuck"]);
  });

  it("still counts multi-word names that contain a common word", () => {
    const docs = ["the shattuck hotel lobby", "delta consulting case comp", ...filler(500, "x")].map(norm);
    const { counts } = countMentions([c("Shattuck Hotel"), c("Delta Consulting", ["delta"])], docs, COMMON);
    expect(counts).toEqual([1, 1]);
  });

  it("counts a distinctive one-word name ('moffitt'), even when popular", () => {
    const docs = [...Array.from({ length: 8 }, () => "studying at moffitt tonight"), "moffitt library floor 4", ...filler(900, "z")].map(norm);
    expect(countMentions([c("Moffitt Library", ["moffitt"])], docs, COMMON).counts).toEqual([9]);
  });

  it("never counts a one-word phrase that is just a number ('510' is the area code, not The 510)", () => {
    const docs = ["call 510 555 1234", "the 510 club meeting", ...filler(300, "x")].map(norm);
    expect(countMentions([c("The 510")], docs, COMMON).counts).toEqual([0]);
  });

  it("ignores short one-word aliases ('aka', 'dg')", () => {
    const docs = ["aka the best", "dg said hi", "alpha kappa alpha step show", ...filler(300, "x")].map(norm);
    expect(countMentions([c("Alpha Kappa Alpha", ["aka"]), c("Delta Gamma", ["dg"])], docs, COMMON).counts).toEqual([1, 0]);
  });
});
