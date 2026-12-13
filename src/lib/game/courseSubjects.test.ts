import { describe, expect, it } from "vitest";
import type { Prompt } from "@/data/schema";
import { canonicalCourseSubjects } from "./courseSubjects";
import { matchLocal } from "./resolver";

const prompt = (entities: { name: string; aliases?: string[] }[]): Prompt =>
  ({
    id: "academic-berkeley-class",
    category: "academic",
    text: "t",
    entities: entities.map((e) => ({ name: e.name, pts: 30, aliases: e.aliases ?? [], note: "" })),
  }) as unknown as Prompt;
const hit = (p: Prompt, typed: string) => matchLocal(p, typed)?.entity.name ?? "miss";

describe("canonicalCourseSubjects", () => {
  it("rewrites a subject name right before a course number", () => {
    expect(canonicalCourseSubjects(["computer", "science", "61a"])).toEqual(["compsci", "61a"]);
    expect(canonicalCourseSubjects(["cs", "61a"])).toEqual(["compsci", "61a"]);
    expect(canonicalCourseSubjects(["poli", "sci", "179"])).toEqual(["polsci", "179"]);
    expect(canonicalCourseSubjects(["industrial", "engineering", "c100"])).toEqual(["indeng", "c100"]);
  });

  it("splits a subject glued to its number", () => {
    expect(canonicalCourseSubjects(["cs61a"])).toEqual(["compsci", "61a"]);
    expect(canonicalCourseSubjects(["mcb32"])).toEqual(["mcellbi", "32"]);
  });

  it("prefers the longest subject name", () => {
    expect(canonicalCourseSubjects(["asian", "american", "studies", "20a"])).toEqual(["asamst", "20a"]);
    expect(canonicalCourseSubjects(["art", "history", "1"])).toEqual(["histart", "1"]);
  });

  it("leaves words alone when no course number follows", () => {
    expect(canonicalCourseSubjects(["computer", "science"])).toEqual(["computer", "science"]);
    expect(canonicalCourseSubjects(["intro", "to", "cs"])).toEqual(["intro", "to", "cs"]);
  });

  it("does not mutate its input", () => {
    const tokens = ["cs", "61a"];
    canonicalCourseSubjects(tokens);
    expect(tokens).toEqual(["cs", "61a"]);
  });
});

describe("matching classes by any subject name", () => {
  const classes = prompt([{ name: "CS 61A" }, { name: "COMPSCI 168" }, { name: "Political Science 179" }, { name: "IEOR 142" }]);

  it("accepts the department's full name, short name or code", () => {
    expect(hit(classes, "computer science 61a")).toBe("CS 61A");
    expect(hit(classes, "compsci 61a")).toBe("CS 61A");
    expect(hit(classes, "cs 168")).toBe("COMPSCI 168");
    expect(hit(classes, "poli sci 179")).toBe("Political Science 179");
    expect(hit(classes, "polsci 179")).toBe("Political Science 179");
    expect(hit(classes, "industrial engineering 142")).toBe("IEOR 142");
    expect(hit(classes, "indeng 142")).toBe("IEOR 142");
  });

  it("keeps course numbers exact", () => {
    expect(hit(classes, "computer science 61b")).toBe("miss");
  });

  it("never lets a subject form override another answer's own name", () => {
    const p = prompt([{ name: "Data 8", aliases: ["cs c8"] }, { name: "COMPSCI C8" }]);
    expect(hit(p, "cs c8")).toBe("Data 8");
    expect(hit(p, "compsci c8")).toBe("COMPSCI C8");
  });
});
