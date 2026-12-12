import { describe, expect, it } from "vitest";
import { callinkCandidates, cleanOrgName, parseCallinkTsv } from "./sources/callink";

const TSV = [
  "Name\tCategories\tURL\tSummary",
  "*New Callink Feature: Blue Heart Initiative 💙\t\thttps://callink.berkeley.edu/organization/blueheartinitiative\tA notice.",
  "2025-2026 RSO Training Demonstration Group  💙\tService Student Organizations\thttps://callink.berkeley.edu/organization/x\ttest",
  "180 Degrees Consulting at Berkeley \tASUC Sponsored 2026-27-Student Activity Groups; Professional Student Organizations; Undergraduate Organizations\thttps://callink.berkeley.edu/organization/180dcberkeley\tConsulting for nonprofits.",
  "Aerospace SAE 💙\tEngineering/Computer Science Student Organizations ; Undergraduate Organizations; Blue Heart Initiative Category\thttps://callink.berkeley.edu/organization/asae\tWe build aircraft.",
  "Acacia\tCalGreeks Interfraternity Council (IFC) Fraternities\thttps://callink.berkeley.edu/organization/acacia\t&quot;Old because it is good.&quot;",
  "Campus Dept | University Health Services\tCampus Departments; Health & Wellness Student Organizations\thttps://callink.berkeley.edu/organization/uhs\tCampus health.",
  "ASUC Office of the Transfer Student Representative - A Student\tUndergraduate Organizations; Service Student Organizations\thttps://callink.berkeley.edu/organization/t\tAn office.",
  "CALLINK TEST ORGANIZATION\tService Student Organizations\thttps://callink.berkeley.edu/organization/test\ttest",
  "Optometry Class of 2027 at Berkeley\tGraduate Student Organizations; Academic Student Organizations\thttps://callink.berkeley.edu/organization/o\tA class.",
  "Food, Equity, Entrepreneurship, &amp; Development\tService Student Organizations\thttps://callink.berkeley.edu/organization/feed\tFood.",
  "ASUC Elections Council\tASUC Government Offices; Undergraduate Organizations\thttps://callink.berkeley.edu/organization/elections\tRuns elections.",
  "",
].join("\n");

describe("callink", () => {
  it("parses the export and decodes entities", () => {
    const orgs = parseCallinkTsv(TSV);
    expect(orgs).toHaveLength(11);
    expect(orgs[3].categories).toEqual(["Engineering/Computer Science Student Organizations", "Undergraduate Organizations", "Blue Heart Initiative Category"]);
    expect(orgs[4].summary).toBe('"Old because it is good."');
  });

  it("cleans display names into answers and aliases", () => {
    expect(cleanOrgName("Aerospace SAE 💙")).toEqual({ name: "Aerospace SAE", aliases: [] });
    expect(cleanOrgName("Gamma Phi Beta (Gamma Phi)")).toEqual({ name: "Gamma Phi Beta", aliases: ["Gamma Phi"] });
    expect(cleanOrgName("Lambda Theta Phi, Latin Fraternity, Inc.")).toEqual({ name: "Lambda Theta Phi Latin Fraternity", aliases: ["Lambda Theta Phi"] });
    expect(cleanOrgName("Phi Beta Sigma, Fraternity Incorporated")).toEqual({ name: "Phi Beta Sigma Fraternity", aliases: ["Phi Beta Sigma"] });
    expect(cleanOrgName("Alpha Phi Alpha Fraternity, Inc., Alpha Epsilon Chapter")).toEqual({ name: "Alpha Phi Alpha Fraternity", aliases: ["Alpha Phi Alpha"] });
    expect(cleanOrgName("Amnesty International at Berkeley (formerly known as Amnesty International)")).toEqual({
      name: "Amnesty International at Berkeley",
      aliases: ["Amnesty International"],
    });
    expect(cleanOrgName("Californians, The")).toEqual({ name: "The Californians", aliases: [] });
    expect(cleanOrgName("SBC Strategy Consulting [Formerly known as Seed Base Consulting]")).toEqual({
      name: "SBC Strategy Consulting",
      aliases: ["Seed Base Consulting"],
    });
    expect(cleanOrgName("ASUC - Open Computing Facility")).toEqual({ name: "Open Computing Facility", aliases: ["ASUC - Open Computing Facility"] });
  });

  it("skips CalLink notices, test groups and government offices", () => {
    const names = callinkCandidates(parseCallinkTsv(TSV), {}).map((c) => c.name);
    expect(names).toEqual(["180 Degrees Consulting at Berkeley", "Aerospace SAE", "Acacia", "Food, Equity, Entrepreneurship, & Development"]);
  });

  it("filters by category and keyword", () => {
    const orgs = parseCallinkTsv(TSV);
    expect(callinkCandidates(orgs, { include: ["Engineering/Computer Science"] }).map((c) => c.name)).toEqual(["Aerospace SAE"]);
    expect(callinkCandidates(orgs, { exclude: ["CalGreeks"] }).map((c) => c.name)).toEqual(["180 Degrees Consulting at Berkeley", "Aerospace SAE", "Food, Equity, Entrepreneurship, & Development"]);
    expect(callinkCandidates(orgs, { include: ["Professional"], keywords: "consult" }).map((c) => c.name)).toEqual(["180 Degrees Consulting at Berkeley"]);
    expect(callinkCandidates(orgs, { keywords: "nonprofit" }).map((c) => c.name)).toEqual(["180 Degrees Consulting at Berkeley"]);
    expect(callinkCandidates(orgs, { keywords: "nonprofit", nameOnly: true })).toEqual([]);
    expect(callinkCandidates(orgs, { include: ["CalGreeks"] })[0]).toMatchObject({ name: "Acacia", sourceUrl: "https://callink.berkeley.edu/organization/acacia" });
  });
});
