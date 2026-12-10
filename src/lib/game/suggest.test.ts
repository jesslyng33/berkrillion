import { describe, expect, it } from "vitest";
import type { Entity, Prompt } from "@/data/schema";
import { suggest } from "./suggest";

const ent = (name: string, ...aliases: string[]): Entity => ({ name, pts: 30, note: "", aliases });

const prompt = (entities: Entity[]): Prompt => ({
  id: "test",
  category: "location",
  pack: "lore",
  text: "Name a thing",
  entities,
});

const buildings = prompt([
  ent("Sather Tower", "campanile"),
  ent("Wheeler Hall"),
  ent("Dwinelle Hall"),
  ent("Soda Hall"),
  ent("Evans Hall"),
  ent("Doe Library", "doe"),
  ent("Moffitt Library", "moffitt"),
  ent("Hearst Memorial Mining Building"),
]);

const food = prompt([
  ent("Chez Panisse", "chez panisse cafe"),
  ent("Cheese Board Pizza", "cheeseboard"),
  ent("Top Dog"),
  ent("Sliver Pizzeria", "sliver"),
]);

const classes = prompt([ent("CS 61A", "61a", "cs61a"), ent("CS 61B", "61b", "cs61b"), ent("Data 8", "data8")]);

const majors = prompt([
  ent("Italian Studies", "italian"),
  ent("Philosophy", "phil"),
  ent("Data Science", "data sci"),
  ent("Public Health"),
]);

const profs = prompt([ent("Joseph Gonzalez", "gonzalez", "joey gonzalez"), ent("Don Moore", "moore"), ent("Dawn Song", "song")]);

const clubs = prompt([
  ent("Alpha Kappa Psi", "akpsi", "alpha kappa", "alpha kappa psi berkeley"),
  ent("Berkeley Investment Group", "big"),
  ent("Data Science Society", "dss"),
]);

const nameOf = (p: Prompt, raw: string) => suggest(p, raw)?.entity.name ?? null;

describe("suggest", () => {
  it("suggests the answer a misspelling is clearly aiming at", () => {
    expect(nameOf(food, "chez panise restaurant")).toBe("Chez Panisse");
    expect(nameOf(buildings, "hearst mining bldg")).toBe("Hearst Memorial Mining Building");
  });

  it("is word-order tolerant", () => {
    expect(nameOf(buildings, "tower sather")).toBe("Sather Tower");
  });

  it("does not suggest on a generic word shared by many answers", () => {
    expect(nameOf(buildings, "hall")).toBeNull();
    expect(nameOf(buildings, "library")).toBeNull();
  });

  it("never suggests across different numbers", () => {
    expect(nameOf(classes, "cs 61c")).toBeNull();
    expect(nameOf(classes, "data 100")).toBeNull();
  });

  it("returns nothing for gibberish or very short input", () => {
    expect(nameOf(food, "asdfgh")).toBeNull();
    expect(nameOf(food, "zz")).toBeNull();
    expect(nameOf(food, "")).toBeNull();
  });

  it("does not suggest when the input is only a fragment of a longer answer", () => {
    expect(nameOf(buildings, "memorial")).toBeNull();
  });

  it("does not suggest when most of what was typed is something else", () => {
    expect(nameOf(majors, "almare gelato italiano")).toBeNull();
    expect(nameOf(majors, "phil chenier")).toBeNull();
    expect(nameOf(majors, "global public health brigades")).toBeNull();
  });

  it("does not suggest someone else who only shares a last name", () => {
    expect(nameOf(profs, "tony gonzalez")).toBeNull();
    expect(nameOf(profs, "gordon moore")).toBeNull();
    expect(nameOf(profs, "joseph gonzales")).toBe("Joseph Gonzalez");
  });

  it("does not suggest from a partial-name alias or a short acronym inside other words", () => {
    expect(nameOf(clubs, "pi kappa alpha")).toBeNull();
    expect(nameOf(clubs, "kappa alpha theta")).toBeNull();
    expect(nameOf(clubs, "the big c")).toBeNull();
    expect(nameOf(clubs, "alpha kapa psi")).toBe("Alpha Kappa Psi");
  });

  it("ignores filler words like 'place' and 'restaurant'", () => {
    expect(nameOf(food, "cheese bored pizza place")).toBe("Cheese Board Pizza");
  });

  it("reports confidence between 0 and 1", () => {
    const s = suggest(food, "chez panise");
    expect(s).not.toBeNull();
    expect(s!.confidence).toBeGreaterThan(0);
    expect(s!.confidence).toBeLessThanOrEqual(1);
  });
});
