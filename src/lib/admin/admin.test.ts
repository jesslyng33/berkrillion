import { describe, expect, it } from "vitest";
import { adminAllowed } from "./access";
import { promptsForDate } from "@/lib/daily/schedule";
import { HAS_CONTENT, localBank, localFiles } from "@/test/localBank";
import { adminData, answersFor, dayGroups, groupByTier, promptRows, TIER_ORDER, tierCounts, type AdminAnswer, type AdminData } from "./tiers";

let data: AdminData | null = null;
const real = (): AdminData => (data ??= adminData(localFiles()));

describe("adminAllowed", () => {
  it("is open under npm run dev", () => {
    expect(adminAllowed({ NODE_ENV: "development" })).toBe(true);
  });
  it("is always closed on the live site, whatever env is set", () => {
    expect(adminAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(adminAllowed({ NODE_ENV: "production", ADMIN_KEY: "a-long-enough-secret" } as { NODE_ENV: string })).toBe(false);
  });
  it("is closed when NODE_ENV is missing", () => {
    expect(adminAllowed({})).toBe(false);
  });
});

describe("tier buckets", () => {
  const answers: AdminAnswer[] = [
    { name: "A", tier: "Plankton" },
    { name: "B", tier: "Deep Cut" },
    { name: "C", tier: "Plankton" },
    { name: "D", tier: "One in a Krillion" },
  ];

  it("counts every tier, zero included", () => {
    const counts = tierCounts(answers);
    expect(counts).toMatchObject({ Plankton: 2, "Deep Cut": 1, "One in a Krillion": 1, Rare: 0, Schooler: 0, "Too Clever": 0 });
  });

  it("groups rarest first and keeps file order inside a tier", () => {
    const groups = groupByTier(answers);
    expect(groups.map((g) => g.tier)).toEqual(TIER_ORDER);
    expect(groups[0]).toMatchObject({ tier: "One in a Krillion", points: 100 });
    expect(groups.find((g) => g.tier === "Plankton")?.answers.map((a) => a.name)).toEqual(["A", "C"]);
  });
});

describe.skipIf(!HAS_CONTENT)("promptRows", () => {
  it("puts Day 1's seven prompts first, each scheduled on day 1", () => {
    const rows = promptRows(real(), 7);
    expect(rows.slice(0, 7).every((r) => r.days[0] === 1)).toBe(true);
    expect(rows.slice(0, 7).every((r) => r.total === answersFor(real(), r.id)?.length)).toBe(true);
  });

  it("groups by day in each day's asking order", () => {
    const { days } = dayGroups(real(), 3);
    expect(days.map((d) => d.day)).toEqual([1, 2, 3]);
    for (const d of days) expect(d.prompts.map((p) => p.id)).toEqual(promptsForDate(localBank(), d.date).map((p) => p.id));
  });

  it("returns null for an unknown prompt", () => {
    expect(answersFor(real(), "no-such-prompt")).toBeNull();
  });
});
