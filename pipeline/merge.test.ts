import { describe, expect, it } from "vitest";
import { mergePrompt, rebalanceAnswers } from "./merge";
import type { AutoTier } from "./tier";
import type { Scored, StoredAnswer } from "./types";

const sc = (name: string, score: number, aliases: string[] = []): Scored => ({ name, aliases, ids: {}, attrs: {}, signals: { mentions: Math.round(score * 100) }, score, sourceUrl: `https://example.org/${name}` });

const existing: StoredAnswer[] = [
  { name: "Cheese Board Pizza", tier: "Schooler", aliases: ["cheeseboard"], note: "co-op", source: "https://cheeseboard" },
  { name: "Secret Spot", tier: "Rare" },
  { name: "Pegasus", tier: "Too Clever" },
  { name: "Locked Cafe", tier: "Rare", locked: true },
];

const candidates = [sc("The Cheese Board Pizza", 0.9, ["cheese board"]), sc("Pegasus", 0.8), sc("Locked Cafe", 0.7), sc("Brand New Cafe", 0.6)];
const tiers: AutoTier[] = ["Plankton", "Plankton", "Schooler", "Rare"];

describe("mergePrompt", () => {
  const { answers, report } = mergePrompt(existing, candidates, tiers);
  const byName = Object.fromEntries(answers.map((a) => [a.name, a]));

  it("re-tiers matched answers but keeps their notes, links and aliases", () => {
    expect(byName["Cheese Board Pizza"]).toMatchObject({ tier: "Plankton", note: "co-op", source: "https://cheeseboard" });
    // "The Cheese Board Pizza" normalizes to the answer's own name, so it is dropped as a redundant alias.
    expect(byName["Cheese Board Pizza"].aliases).toEqual(["cheeseboard", "cheese board"]);
    expect(report.retiered).toEqual([{ name: "Cheese Board Pizza", from: "Schooler", to: "Plankton", score: 0.9 }]);
  });

  it("never changes curated or locked answers' tiers", () => {
    expect(byName["Pegasus"].tier).toBe("Too Clever");
    expect(byName["Locked Cafe"]).toMatchObject({ tier: "Rare", locked: true });
  });

  it("keeps answers the sources don't know and reports them", () => {
    expect(byName["Secret Spot"]).toEqual({ name: "Secret Spot", tier: "Rare" });
    expect(report.notInSources).toEqual(["Secret Spot"]);
  });

  it("adds new candidates with their source link and signals", () => {
    expect(byName["Brand New Cafe"]).toMatchObject({ tier: "Rare", source: "https://example.org/Brand New Cafe", signals: { mentions: 60 } });
  });

  it("keeps an existing answer's tier when the sources have no evidence for it", () => {
    const { answers: out } = mergePrompt([{ name: "Jared Goff", tier: "Plankton" }], [{ ...sc("Jared Goff", 0), signals: { pageviews: 0 } }], ["Deep Cut"]);
    expect(out[0].tier).toBe("Plankton");
  });

  it("with retier off, only adds new answers and keeps every existing tier", () => {
    const { answers: out, report: r } = mergePrompt(existing, candidates, tiers, { retier: false });
    expect(Object.fromEntries(out.map((a) => [a.name, a.tier]))).toMatchObject({ "Cheese Board Pizza": "Schooler", "Brand New Cafe": "Rare" });
    expect(r.retiered).toEqual([]);
  });

  it("matches names that differ only by a generic trailing word, instead of adding duplicates", () => {
    const { answers: out, report: r } = mergePrompt([{ name: "Stebbins Hall", tier: "Rare" }], [sc("Stebbins", 0.5), sc("Doe Library", 0.4)], ["Schooler", "Rare"]);
    expect(out.map((a) => a.name)).toEqual(["Stebbins Hall", "Doe Library"]);
    expect(r.added.map((a) => a.name)).toEqual(["Doe Library"]);
  });

  it("applies a tier pinned in the spec to new and existing answers, but never to locked ones", () => {
    const pinned = (name: string, tier: string) => ({ ...sc(name, 0.9), attrs: { tier } });
    const { answers: out } = mergePrompt(
      [{ name: "Gourmet Ghetto", tier: "Plankton" }, { name: "Locked Cafe", tier: "Rare", locked: true }],
      [pinned("Gourmet Ghetto", "Rare"), pinned("Locked Cafe", "Plankton"), pinned("Brand New", "Too Clever")],
      ["Plankton", "Plankton", "Plankton"],
    );
    expect(Object.fromEntries(out.map((a) => [a.name, a.tier]))).toEqual({ "Gourmet Ghetto": "Rare", "Locked Cafe": "Rare", "Brand New": "Too Clever" });
  });

  it("treats a trailing 'at Berkeley' / '@ Berkeley' / 'at Cal' as the same name", () => {
    const { answers: out, report: r } = mergePrompt(
      [{ name: "180 Degrees Consulting", tier: "Plankton" }, { name: "Entrepreneurs at Berkeley", tier: "Plankton" }],
      [sc("180 Degrees Consulting at Berkeley", 0.5), sc("Entrepreneurs @ Berkeley", 0.4), sc("Women in Business at Cal", 0.3)],
      ["Schooler", "Rare", "Rare"],
    );
    expect(out.map((a) => a.name)).toEqual(["180 Degrees Consulting", "Entrepreneurs at Berkeley", "Women in Business at Cal"]);
    expect(r.added.map((a) => a.name)).toEqual(["Women in Business at Cal"]);
  });

  it("is idempotent", () => {
    const again = mergePrompt(answers, candidates, tiers);
    expect(again.answers).toEqual(answers);
    expect(again.report.added).toEqual([]);
    expect(again.report.retiered).toEqual([]);
  });
});

describe("demoteUnseen", () => {
  const before: StoredAnswer[] = [
    { name: "Famous Player", tier: "Rare" },
    { name: "Unknown Player", tier: "Plankton" },
    { name: "Gone Player", tier: "Schooler" },
    { name: "Hand Pick", tier: "Too Clever" },
  ];
  const scored = [sc("Famous Player", 0.9), sc("Unknown Player", 0), sc("Hand Pick", 0)];
  const tiers: AutoTier[] = ["Plankton", "Deep Cut", "Deep Cut"];

  it("sends answers with no evidence to Deep Cut, but keeps curated picks", () => {
    const { answers } = mergePrompt(before, scored, tiers, { retier: true, demoteUnseen: true });
    expect(answers.map((a) => a.tier)).toEqual(["Plankton", "Deep Cut", "Deep Cut", "Too Clever"]);
  });

  it("keeps old tiers without the option", () => {
    const { answers } = mergePrompt(before, scored, tiers, { retier: true });
    expect(answers.map((a) => a.tier)).toEqual(["Plankton", "Plankton", "Schooler", "Too Clever"]);
  });
});

describe("rebalanceAnswers", () => {
  it("reshapes a mostly-Deep-Cut list and leaves hand-picked tiers alone", () => {
    const list: StoredAnswer[] = [
      { name: "Pres", tier: "Plankton" },
      { name: "Clever", tier: "Too Clever" },
      ...Array.from({ length: 19 }, (_, i) => ({ name: `m${i}`, tier: "Deep Cut" })),
    ];
    const out = rebalanceAnswers(list);
    const count = (t: string) => out.filter((a) => a.tier === t).length;
    expect(out[0].tier).toBe("Plankton");
    expect(out[1].tier).toBe("Too Clever");
    expect([count("Plankton"), count("Schooler"), count("Rare"), count("Deep Cut")]).toEqual([5, 7, 5, 3]);
    expect(rebalanceAnswers(out)).toEqual(out);
  });

  it("leaves pinned answers where the spec put them", () => {
    const list: StoredAnswer[] = [{ name: "Pinned", tier: "Deep Cut" }, ...Array.from({ length: 9 }, (_, i) => ({ name: `m${i}`, tier: "Deep Cut" }))];
    const out = rebalanceAnswers(list, () => 0, (a) => a.name === "Pinned");
    expect(out[0].tier).toBe("Deep Cut");
  });
});
