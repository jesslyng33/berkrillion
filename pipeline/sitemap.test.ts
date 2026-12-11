import { describe, expect, it } from "vitest";
import { cleanListingName, embeddedArray, isNameLike, pageCandidate, sitemapUrls } from "./sources/sitemap";

const spec = {
  url: "https://x.org/sitemap.xml",
  urlPattern: "/clubs/",
  namePattern: "<title>([^<]+)</title>",
  stripFromName: " — UC Berkeley Club \\| Berkeley Goggles$",
  aliasesPattern: '\\\\"tags\\\\":(\\[[^\\]]*\\])',
  filterPattern: '\\\\"filters\\\\":(\\[[^\\]]*\\])',
};
const html =
  '<title>Berkeley Consulting — UC Berkeley Club | Berkeley Goggles</title><script>push("\\"filters\\":[\\"Consulting\\"],\\"tags\\":[\\"BC\\",\\"semester-long client engagements\\",\\"Berkeley Consulting\\"]")</script>';

describe("sitemap source", () => {
  it("keeps only matching page URLs", () => {
    expect(sitemapUrls("<url><loc>https://x.org/clubs/a</loc></url><url><loc>https://x.org/privacy</loc></url>", "/clubs/")).toEqual(["https://x.org/clubs/a"]);
  });

  it("reads JSON arrays from escaped flight data", () => {
    expect(embeddedArray(html, spec.filterPattern)).toEqual(["Consulting"]);
  });

  it("treats acronyms and short capitalized names as aliases, not descriptions", () => {
    expect(isNameLike("BC")).toBe(true);
    expect(isNameLike("ML@B")).toBe(true);
    expect(isNameLike("semester-long client engagements")).toBe(false);
    expect(isNameLike("Finance")).toBe(false);
  });

  it("builds a candidate with its name, acronym and categories", () => {
    expect(pageCandidate(html, "https://x.org/clubs/bc", spec)).toEqual({
      name: "Berkeley Consulting",
      aliases: ["BC"],
      ids: {},
      attrs: { filters: "Consulting" },
      sourceUrl: "https://x.org/clubs/bc",
    });
    expect(pageCandidate(html, "u", { ...spec, include: ["Technology"] })).toBeNull();
  });

  it("cleans directory listing names", () => {
    expect(cleanListingName("Noetherian Ring, The")).toEqual({ name: "The Noetherian Ring", aliases: [] });
    expect(cleanListingName("Cal Bhangra (formerly Golden Bear Competitive Bhangra)")).toEqual({ name: "Cal Bhangra", aliases: ["Golden Bear Competitive Bhangra"] });
    expect(cleanListingName("Future Advancers of Science and Technology - 2023-24").name).toBe("Future Advancers of Science and Technology");
    expect(cleanListingName("Management, Entrepreneurship &amp;amp; Technology Student Board").name).toBe("Management, Entrepreneurship & Technology Student Board");
  });
});
