import { describe, expect, it } from "vitest";
import type { Entity, Prompt } from "@/data/schema";
import { judgeGuess } from "./judge";

const ent = (name: string, ...aliases: string[]): Entity => ({ name, pts: 30, note: "", aliases });

const football = {
  id: "t",
  category: "people",
  pack: "lore",
  text: "Name a Cal football player",
  entities: [ent("Aaron Rodgers", "rodgers"), ent("Marshawn Lynch", "beast mode"), ent("Jared Goff")],
} satisfies Prompt;

const buildings = {
  id: "b",
  category: "location",
  pack: "lore",
  text: "Name a Berkeley building",
  entities: [
    ent("Wheeler Hall"),
    ent("Moffitt Library", "moffitt"),
    ent("Doe Library", "doe"),
    ent("Soda Hall"),
    ent("Evans Hall"),
    ent("Sather Tower", "campanile"),
    ent("Dwinelle Hall"),
  ],
} satisfies Prompt;

describe("judgeGuess", () => {
  it("sends exact names, aliases and simple variants right away", () => {
    expect(judgeGuess(football, "Aaron Rodgers")).toMatchObject({ kind: "match", entity: { name: "Aaron Rodgers" } });
    expect(judgeGuess(football, "beast mode")).toMatchObject({ kind: "match", entity: { name: "Marshawn Lynch" } });
    expect(judgeGuess(buildings, "wheeler")).toMatchObject({ kind: "match", entity: { name: "Wheeler Hall" } });
  });

  it("asks instead of sending when the guess is only a typo away", () => {
    expect(judgeGuess(football, "aaron rogers")).toMatchObject({ kind: "suggest", entity: { name: "Aaron Rodgers" } });
    expect(judgeGuess(buildings, "moffit library")).toMatchObject({ kind: "suggest", entity: { name: "Moffitt Library" } });
  });

  it("is a plain miss when nothing is close", () => {
    expect(judgeGuess(football, "tom brady")).toEqual({ kind: "miss" });
    expect(judgeGuess(football, "   ")).toEqual({ kind: "miss" });
  });
});
