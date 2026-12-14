import { describe, expect, it } from "vitest";
import type { Prompt } from "@/data/schema";
import { judgeGuess } from "./judge";
import { matchLocal, oneSlip, wordsClose } from "./resolver";

const prompt = (names: string[]): Prompt =>
  ({ id: "t", category: "people", text: "t", entities: names.map((name) => ({ name, pts: 30, aliases: [], note: "" })) }) as unknown as Prompt;
const hit = (p: Prompt, typed: string) => {
  const m = matchLocal(p, typed);
  return m ? `${m.via}:${m.entity.name}` : "miss";
};

describe("typo matching", () => {
  const people = prompt(["Michael Mann", "David Chan", "Jennifer Chayes", "Steve Wozniak", "Marshawn Lynch"]);

  it("does not turn one person into another who shares a first name", () => {
    expect(hit(people, "Michael Ball")).toBe("miss");
    expect(hit(people, "David Card")).toBe("miss");
    expect(hit(people, "Jennifer Chatman")).toBe("miss");
    expect(hit(prompt(["Medieval Studies"]), "Media Studies")).toBe("miss");
  });

  it("still forgives real misspellings, word by word", () => {
    expect(hit(people, "steve wosniac")).toBe("fuzzy:Steve Wozniak");
    expect(hit(people, "marshon lynche")).toBe("fuzzy:Marshawn Lynch");
    const mcb = judgeGuess(prompt(["Molecular and Cell Biology", "Integrative Biology"]), "molecular sell biollogy");
    expect(mcb.kind === "suggest" && mcb.entity.name).toBe("Molecular and Cell Biology");
  });

  it("forgives a single extra, missing or wrong letter anywhere in a full name, start and end included", () => {
    const players = prompt(["Sam Chapman", "Joe Igber", "Fernando Mendoza", "Aaron Rodgers"]);
    for (const typed of ["asam chapman", "am chapman", "sam chapmann", "jo igber", "joe igberr", "fernando mendozaa", "ernando mendoza", "fernando mendoz", "xaron rodgers", "aaron rodgersa"]) {
      expect(hit(players, typed), typed).toMatch(/^fuzzy:/);
    }
    expect(hit(players, "asam chapman")).toBe("fuzzy:Sam Chapman");
    expect(hit(players, "jo igber")).toBe("fuzzy:Joe Igber");
  });

  it("oneSlip spots exactly one added, dropped, wrong or swapped letter", () => {
    for (const [a, b] of [["asam", "sam"], ["sam", "sams"], ["xam", "sam"], ["sma", "sam"], ["mendozaa", "mendoza"], ["sma", "sam"]]) {
      expect(oneSlip(a, b), `${a}/${b}`).toBe(true);
      expect(oneSlip(b, a), `${b}/${a}`).toBe(true);
    }
    for (const [a, b] of [["sam", "sam"], ["sam", "samuel"], ["sam", "tom"], ["asams", "sam"], ["abcd", "badc"]]) expect(oneSlip(a, b), `${a}/${b}`).toBe(false);
  });

  it("prefers the answer fewer edits away", () => {
    expect(hit(prompt(["Dave Smith", "Dave Smithers"]), "dave smiths")).toBe("fuzzy:Dave Smith");
  });

  it("allows 1 typo per short word and 2 per word of 7+ letters", () => {
    expect(wordsClose(["jon", "smith"], ["john", "smith"])).toBe(true);
    expect(wordsClose(["jhn", "smth"], ["john", "smith"])).toBe(true);
    expect(wordsClose(["michael", "ball"], ["michael", "mann"])).toBe(false);
    expect(wordsClose(["wosniac"], ["wozniak"])).toBe(true); // single words: the whole-key limit decides
  });

  it("keeps course numbers exact", () => {
    expect(hit(prompt(["CS 61B"]), "cs 61a")).toBe("miss");
  });

  it("only offers a short-nickname typo when exactly one answer is that close", () => {
    const greek = prompt(["Pi Kappa Alpha", "Phi Kappa Psi"]);
    (greek.entities[0] as { aliases: string[] }).aliases.push("pike");
    (greek.entities[1] as { aliases: string[] }).aliases.push("phipsi");
    expect(hit(greek, "pkie")).toBe("fuzzy:Pi Kappa Alpha");
    const twins = prompt(["Alpha Club", "Beta Club"]);
    (twins.entities[0] as { aliases: string[] }).aliases.push("abcd");
    (twins.entities[1] as { aliases: string[] }).aliases.push("abce");
    expect(hit(twins, "abcf")).toBe("miss");
  });
});
