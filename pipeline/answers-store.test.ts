import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { readUpcoming, writePromptAnswers } from "./answers-store";

let root: string;
const upcomingFile = () => path.join(root, "src/data/answers/upcoming/bayarea.json");
const usedFile = () => path.join(root, "src/data/answers/used/bayarea.json");
const writeJson = (file: string, v: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(v));
};
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "answers-store-"));
  writeJson(path.join(root, "src/data/prompts/used.json"), [{ id: "bayarea-city-near-berkeley", usedOn: "2026-12-10" }]);
  writeJson(upcomingFile(), { "bayarea-bart-stop": [{ name: "Ashby", tier: "Rare" }], "bayarea-bart-line": [] });
  writeJson(usedFile(), { "bayarea-city-near-berkeley": [{ name: "Albany", tier: "Plankton" }] });
});

describe("writePromptAnswers", () => {
  it("replaces only that prompt in upcoming/, keeping every other prompt", () => {
    const res = writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Schooler" }]);
    expect(res).toBe("written");
    expect(read(upcomingFile())).toEqual({ "bayarea-bart-stop": [{ name: "Ashby", tier: "Schooler" }], "bayarea-bart-line": [] });
  });

  it("never writes a prompt listed in prompts/used.json, anywhere", () => {
    const before = fs.readFileSync(upcomingFile(), "utf8");
    const res = writePromptAnswers(root, "bayarea", "bayarea-city-near-berkeley", [{ name: "Albany", tier: "Rare" }]);
    expect(res).toBe("skipped-used");
    expect(fs.readFileSync(upcomingFile(), "utf8")).toBe(before);
    expect(read(usedFile())["bayarea-city-near-berkeley"][0].tier).toBe("Plankton");
  });

  it("re-reads the file at write time, so changes made meanwhile are kept", () => {
    // Another session archives bayarea-bart-line and adds a prompt after this run started.
    writeJson(upcomingFile(), { "bayarea-bart-stop": [{ name: "Ashby", tier: "Rare" }], "bayarea-new-prompt": [] });
    writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Schooler" }]);
    expect(read(upcomingFile())).toEqual({ "bayarea-bart-stop": [{ name: "Ashby", tier: "Schooler" }], "bayarea-new-prompt": [] });
  });

  it("refuses to overwrite a prompt that changed since the build read it", () => {
    const before = readUpcoming(root, "bayarea", "bayarea-bart-stop")!;
    writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Rare", aliases: ["ashby station"] }]);
    const stale = writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Plankton" }], before);
    expect(stale).toBe("skipped-changed");
    expect(read(upcomingFile())["bayarea-bart-stop"][0].aliases).toEqual(["ashby station"]);
    const fresh = readUpcoming(root, "bayarea", "bayarea-bart-stop")!;
    expect(writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Plankton" }], fresh)).toBe("written");
  });

  it("skips a prompt that left upcoming/ during the run instead of re-adding it", () => {
    writeJson(upcomingFile(), { "bayarea-bart-line": [] });
    expect(writePromptAnswers(root, "bayarea", "bayarea-bart-stop", [{ name: "Ashby", tier: "Schooler" }])).toBe("skipped-missing");
    expect(read(upcomingFile())).toEqual({ "bayarea-bart-line": [] });
  });
});

describe("writePromptAnswers across processes", () => {
  it("serializes concurrent writers so no prompt's update is lost", async () => {
    const { spawn } = await import("node:child_process");
    const ids = Array.from({ length: 8 }, (_, i) => `bayarea-p${i}`);
    writeJson(upcomingFile(), Object.fromEntries(ids.map((id) => [id, []])));
    const script = path.resolve(__dirname, "answers-store.ts");
    await Promise.all(
      ids.map(
        (id) =>
          new Promise<void>((resolve, reject) => {
            const code = `import { writePromptAnswers } from ${JSON.stringify(script)}; writePromptAnswers(${JSON.stringify(root)}, "bayarea", ${JSON.stringify(id)}, [{ name: ${JSON.stringify(id)}, tier: "Rare" }]);`;
            const child = spawn("npx", ["tsx", "--eval", code], { stdio: "ignore" });
            child.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(`writer exited ${c}`))));
          }),
      ),
    );
    const data = read(upcomingFile());
    for (const id of ids) expect(data[id]).toEqual([{ name: id, tier: "Rare" }]);
  }, 60_000);
});

describe("readUpcoming", () => {
  it("returns null for used prompts and prompts not in upcoming/", () => {
    expect(readUpcoming(root, "bayarea", "bayarea-city-near-berkeley")).toBeNull();
    expect(readUpcoming(root, "bayarea", "bayarea-nope")).toBeNull();
    expect(readUpcoming(root, "bayarea", "bayarea-bart-stop")).toEqual([{ name: "Ashby", tier: "Rare" }]);
  });
});
