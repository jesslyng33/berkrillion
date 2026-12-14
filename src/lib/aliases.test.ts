import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Prompt } from "@/data/schema";
import { HAS_CONTENT } from "@/test/localBank";
import { aliasAdditions, proposeAliases } from "./aliases";
import { judgeGuess } from "./game/judge";

const one = (promptId: string, name: string, others: string[] = []) =>
  aliasAdditions(promptId, [{ name }, ...others.map((n) => ({ name: n }))])[0];

describe("alias rules", () => {
  it("abbreviates Greek letters", () => {
    expect(one("greek-berkeley-frat", "Phi Kappa Sigma")).toContain("pks");
  });

  it("drops org words and 'at Berkeley' from clubs", () => {
    expect(one("clubs-berkeley-consulting-club", "Berkeley Consulting Club")).toContain("berkeley consulting");
    expect(one("clubs-berkeley-tech-club", "Blockchain at Berkeley")).toContain("blockchain");
    expect(one("clubs-berkeley-business-club", "Berkeley Women in Business")).toContain("bwb");
  });

  it("never shortens a name to just 'berkeley' or to a dangling word", () => {
    expect(one("clubs-berkeley-club", "The Berkeley Group")).not.toContain("berkeley");
    expect(proposeAliases("Science, Technology, and Society", "clubs-berkeley-club")).not.toContain("science technology and");
    expect(one("academic-berkeley-decal", "How to Build a Sports Team")).toEqual([]);
  });

  it("splits acronyms in brackets and real alternative names around a slash", () => {
    expect(one("bayarea-bart-stop", "San Francisco International Airport (SFO)")).toEqual(
      expect.arrayContaining(["san francisco international airport", "sfo"]),
    );
    expect(one("bayarea-bart-stop", "Civic Center/UN Plaza")).toEqual(expect.arrayContaining(["civic center", "un plaza"]));
    expect(one("location-berkeley-library", "South/Southeast Asia Library")).not.toContain("south");
    expect(one("food-berkeley-bar", "Headlands Brewing (Bancroft)")).not.toContain("bancroft");
  });

  it("shortens majors and minors the way players say them", () => {
    expect(one("academic-berkeley-minor", "Nuclear Engineering")).toContain("nuclear");
    expect(one("academic-berkeley-major", "Celtic Studies")).toContain("celtic");
    expect(one("academic-berkeley-major", "Materials Science & Engineering")).toContain("materials science");
    expect(one("academic-berkeley-major", "Computer Science")).not.toContain("computer");
    expect(one("academic-berkeley-major", "Gender and Women's Studies")).toEqual([]);
  });

  it("drops the kind-of-business word from places, but never down to an everyday word", () => {
    expect(one("bayarea-spot-in-sf", "Fort Mason Center")).toContain("fort mason");
    expect(one("food-berkeley-food-spot", "Ike's Pizzeria")).toContain("ikes");
    expect(one("location-berkeley-store", "Sweet Shop")).toEqual([]);
  });

  it("gives clubs their key word, but never a generic or shared one", () => {
    expect(one("clubs-berkeley-consulting-or-startup-club", "Nova Consulting")).toContain("nova");
    expect(one("clubs-berkeley-consulting-or-startup-club", "Phoenix Consulting Group")).toContain("phoenix");
    expect(one("clubs-berkeley-consulting-or-startup-club", "Berkeley Consulting")).not.toContain("consulting");
    expect(one("clubs-berkeley-business-club", "Women in Business")).not.toContain("women");
    expect(one("clubs-berkeley-tech-club", "Machine Learning at Berkeley")).not.toContain("machine");
    expect(one("clubs-berkeley-club", "Operation Smile at Berkeley")).not.toContain("operation");
    expect(one("clubs-berkeley-tech-club", "Product Space")).not.toContain("space");
    expect(one("clubs-berkeley-business-club", "Venture Capital at Berkeley")).not.toContain("venture");
    expect(one("clubs-berkeley-consulting-or-startup-club", "Piedmont Consulting Group at Berkeley")).toContain("piedmont");
    expect(one("clubs-berkeley-consulting-or-startup-club", "Delta Consulting", ["Delta Capital"])).not.toContain("delta");
  });

  it("gives people their last name and first + last name", () => {
    expect(one("people-cal-football-player", "Marshawn Terrell Lynch")).toEqual(expect.arrayContaining(["lynch", "marshawn lynch"]));
    expect(one("clubs-person-in-a-berkeley-tech-club", "Arianne de Guzman")).toContain("de guzman");
  });

  it("does not give people initials", () => {
    expect(one("academic-berkeley-cs-professor", "Raluca Ada Popa")).not.toContain("rap");
  });

  it("drops an alias that would also fit another answer", () => {
    expect(one("people-cal-football-player", "Tony Gonzalez", ["Hugo Gonzalez"])).not.toContain("gonzalez");
    expect(one("people-cal-football-player", "Jared Goff", ["Goff"])).not.toContain("goff");
  });

  it("skips what the matcher already accepts", () => {
    expect(one("location-berkeley-library", "Moffitt Library")).toEqual([]);
  });
});

describe("aliases in play", () => {
  const prompt: Prompt = {
    id: "clubs-berkeley-consulting-club",
    category: "clubs",
    pack: "lore",
    text: "Name a Berkeley consulting club",
    entities: [{ name: "Berkeley Consulting Club", pts: 30, note: "", aliases: ["berkeley consulting"] }],
  };

  it("lets a player type the short name", () => {
    expect(judgeGuess(prompt, "berkeley consulting").kind).toBe("match");
  });
});

describe.skipIf(!HAS_CONTENT)("answer data", () => {
  it("has every rule-based alias (run `npm run aliases` if this fails)", () => {
    const dir = path.join(process.cwd(), "src/data/answers");
    const missing: string[] = [];
    for (const bucket of ["upcoming", "used"]) {
      for (const file of fs.readdirSync(path.join(dir, bucket))) {
        const data = JSON.parse(fs.readFileSync(path.join(dir, bucket, file), "utf8")) as Record<string, { name: string; aliases?: string[] }[]>;
        for (const [promptId, answers] of Object.entries(data)) {
          aliasAdditions(promptId, answers).forEach((add, i) => add.length && missing.push(`${promptId} · ${answers[i].name} → ${add.join(", ")}`));
        }
      }
    }
    expect(missing.slice(0, 10)).toEqual([]);
  }, 30_000); // under 1s alone; scans every answer file, so it can pass 5s when all test files run at once on a busy machine
});
