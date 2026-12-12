import { describe, expect, it } from "vitest";
import { buildOvertureQuery, cleanPlaceName, dropUnmentioned, parseOverture, type OvertureRow } from "./sources/overture";

const BERKELEY: [number, number, number, number] = [-122.33, 37.84, -122.23, 37.91];

const row = (over: Partial<OvertureRow>): OvertureRow => ({
  id: "id",
  name: "Place",
  categories: ["food_and_drink", "non_alcoholic_beverage_venue", "bubble_tea_shop"],
  confidence: 0.9,
  lon: -122.27,
  lat: 37.87,
  ...over,
});

describe("overture query", () => {
  it("filters by bbox first, whole category names, open places, confidence and city", () => {
    const sql = buildOvertureQuery({ bbox: BERKELEY, locality: "Berkeley", categories: ["bubble_tea_shop", "tea_room"] }, "2026-11-18.0");
    expect(sql).toContain("release/2026-11-18.0/theme=places/type=place/*");
    expect(sql.indexOf("bbox.xmin >= -122.33")).toBeLessThan(sql.indexOf("list_intersect"));
    expect(sql).toContain("list_intersect(coalesce(taxonomy.hierarchy, []), ['bubble_tea_shop', 'tea_room'])");
    expect(sql).toContain("NOT IN ('permanently_closed', 'temporarily_closed')");
    expect(sql).toContain(">= 0.6");
    expect(sql).toContain("lower(addresses[1].locality) = lower('Berkeley')");
  });

  it("supports excluded categories and escapes quotes", () => {
    const sql = buildOvertureQuery({ bbox: BERKELEY, categories: ["restaurant"], excludeCategories: ["bar"], locality: "O'Neill", minConfidence: 0.8 }, "2026-11-18.0");
    expect(sql).toContain("['bar'])) = 0");
    expect(sql).toContain("lower('O''Neill')");
    expect(sql).toContain(">= 0.8");
  });

  it("rejects a bad bbox, no categories or a bad release", () => {
    expect(() => buildOvertureQuery({ bbox: [-122.2, 37.84, -122.3, 37.91], categories: ["cafe"] }, "2026-11-18.0")).toThrow();
    expect(() => buildOvertureQuery({ bbox: BERKELEY, categories: [] }, "2026-11-18.0")).toThrow();
    expect(() => buildOvertureQuery({ bbox: BERKELEY, categories: ["cafe"] }, "latest; DROP")).toThrow();
  });
});

describe("overture names", () => {
  it("drops a city suffix and non-Latin script, keeping the original as an alias", () => {
    expect(cleanPlaceName("ChaHalo 茶话弄 - Berkeley", "Berkeley")).toEqual({ name: "ChaHalo", aliases: ["ChaHalo 茶话弄 - Berkeley"] });
    expect(cleanPlaceName("Asha Tea House (Berkeley)", "Berkeley").name).toBe("Asha Tea House");
    expect(cleanPlaceName("Cafe Buenos Aires Berkeley", "Berkeley").name).toBe("Cafe Buenos Aires");
  });

  it("moves a former name into the aliases", () => {
    expect(cleanPlaceName("RareTea - Formerly TeaOne", "Berkeley")).toEqual({ name: "RareTea", aliases: ["RareTea - Formerly TeaOne", "TeaOne"] });
    expect(cleanPlaceName("Cafe Clem (formerly Cafe Durant)", "Berkeley").name).toBe("Cafe Clem");
  });

  it("leaves names that are about the city alone", () => {
    expect(cleanPlaceName("Berkeley Bowl", "Berkeley")).toEqual({ name: "Berkeley Bowl", aliases: [] });
    expect(cleanPlaceName("Top Dog", "Berkeley")).toEqual({ name: "Top Dog", aliases: [] });
    expect(cleanPlaceName("Sushi Berkeley", "Berkeley").name).toBe("Sushi Berkeley"); // one word left: keep the city
    expect(cleanPlaceName("Downtown Berkeley", "Berkeley").name).toBe("Downtown Berkeley");
    expect(cleanPlaceName("University of California Berkeley", "Berkeley").name).toBe("University of California Berkeley");
  });

  it("keeps an all non-Latin name as it is", () => {
    expect(cleanPlaceName("茶话弄").name).toBe("茶话弄");
  });
});

describe("overture rows", () => {
  it("merges chains, adds brand info and links the website or the map", () => {
    const out = parseOverture(
      [
        row({ id: "a", name: "Sharetea", confidence: 0.95, brand_wikidata: "Q1", website: "https://sharetea.com" }),
        row({ id: "b", name: "Sharetea", confidence: 0.99 }),
        row({ id: "c", name: "ChaHalo 茶话弄 - Berkeley", confidence: 0.69 }),
        row({ id: "d", name: null }),
      ],
      "Berkeley",
    );
    expect(out.map((c) => c.name)).toEqual(["Sharetea", "ChaHalo"]);
    expect(out[0]).toMatchObject({ ids: { overture: "a", wikidata: "Q1" }, attrs: { locations: 2, confidence: 0.99 }, sourceUrl: "https://sharetea.com" });
    expect(out[0].attrs.tagCount).toBeUndefined();
    expect(out[1].aliases).toEqual(["ChaHalo 茶话弄 - Berkeley"]);
    expect(out[1].sourceUrl).toMatch(/^https:\/\/explore\.overturemaps\.org\/#18\//);
  });
});

describe("dropUnmentioned", () => {
  const place = (name: string, mentions: number, overture = true) => ({ name, aliases: [], ids: overture ? { overture: name } : {}, attrs: {}, signals: { mentions } });

  it("drops places only Overture found that nobody mentions", () => {
    const { kept, dropped } = dropUnmentioned([place("Highwire Coffee", 14), place("Nest Of Comforts", 0), place("Signal Coffee", 0)], new Set(["signal coffee"]), 1);
    expect(kept.map((c) => c.name)).toEqual(["Highwire Coffee", "Signal Coffee"]); // Signal: another source found it
    expect(dropped).toEqual(["Nest Of Comforts"]);
  });

  it("never drops a place no Overture row backs", () => {
    expect(dropUnmentioned([place("Hand Listed", 0, false)], new Set(), 1).kept).toHaveLength(1);
  });
});
