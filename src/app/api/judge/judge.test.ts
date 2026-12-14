import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prompt } from "@/data/schema";
import { addDays, LAUNCH_DATE, pacificDateKey } from "@/lib/daily/calendar";
import { promptsForDate } from "@/lib/daily/schedule";
import { liveCheckOf } from "@/lib/game/live";
import { HAS_CONTENT, localBank } from "@/test/localBank";
import { GET as getDay } from "../day/[date]/route";
import { POST as judge } from "./route";

/** Each test gets its own IP, so the per-visitor rate limit of one test can't trip another. */
let ipSeq = 0;
const nextIp = () => `10.0.0.${++ipSeq}`;

const post = (body: unknown, ip = nextIp()) =>
  judge(new Request("http://test/api/judge", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) }));
const day = (date: string) => getDay(new Request(`http://test/api/day/${date}`), { params: Promise.resolve({ date }) });

const DATE = LAUNCH_DATE;
let prompts: Prompt[] = [];
let plain: Prompt; // a prompt with no live check, so a miss never calls Google or Wikidata

beforeAll(() => {
  vi.stubEnv("CONTENT_SOURCE", "local");
  if (!HAS_CONTENT) return;
  prompts = promptsForDate(localBank(), DATE);
  plain = prompts.find((p) => !liveCheckOf(p) && p.entities.length > 0)!;
});

afterEach(() => vi.unstubAllEnvs());

describe.skipIf(!HAS_CONTENT)("POST /api/judge", () => {
  it("scores an exact answer with its tier and note", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const e = plain.entities[0];
    const res = await post({ date: DATE, promptId: plain.id, answer: e.name.toUpperCase() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kind: "match", name: e.name, pts: e.pts, note: e.note, via: "bank", others: null });
  });

  it("offers a near miss as a suggestion, without scoring it", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const e = plain.entities.find((x) => x.name.length >= 8)!;
    const res = await post({ date: DATE, promptId: plain.id, answer: `${e.name.slice(0, -1)}x` });
    const body = await res.json();
    expect(["suggest", "match"]).toContain(body.kind);
    if (body.kind === "suggest") expect(typeof body.name).toBe("string");
  });

  it("says miss for a guess that isn't on the list", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const res = await post({ date: DATE, promptId: plain.id, answer: "qqqq zzzz not a thing" });
    expect(await res.json()).toEqual({ kind: "miss" });
  });

  it("only judges prompts in that day's puzzle", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const other = localBank().playablePrompts.find((p) => !prompts.some((q) => q.id === p.id))!;
    const res = await post({ date: DATE, promptId: other.id, answer: other.entities[0].name });
    expect(res.status).toBe(404);
  });

  it("refuses a future day in production", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    vi.stubEnv("NODE_ENV", "production");
    const res = await post({ date: addDays(pacificDateKey(), 1), promptId: plain.id, answer: "x" });
    expect(res.status).toBe(404);
  });

  it("rejects a malformed request", async () => {
    expect((await post({ date: "tomorrow", promptId: "x", answer: "y" })).status).toBe(400);
    expect((await post({ date: DATE, promptId: "x", answer: "y".repeat(200) })).status).toBe(400);
  });

  it("rate limits one visitor", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 301; i++) statuses.push((await post({ date: DATE, promptId: plain.id, answer: "nope" }, ip)).status);
    expect(statuses.slice(0, 300).every((s) => s === 200)).toBe(true);
    expect(statuses[300]).toBe(429);
  });
});

describe.skipIf(!HAS_CONTENT)("GET /api/day/[date]", () => {
  it("returns the day's questions in order, with no answers at all", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const res = await day(DATE);
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text) as { prompts: { id: string; text: string }[] };
    expect(body.prompts.map((p) => p.id)).toEqual(prompts.map((p) => p.id));
    expect(Object.keys(body.prompts[0]).sort()).toEqual(["category", "id", "pack", "text"]);
    expect(text).not.toContain("entities");
    for (const p of prompts) for (const e of p.entities.slice(0, 5)) expect(text).not.toContain(JSON.stringify(e.name));
  });

  it("is a 404 for a future day in production, and for a day before launch", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    vi.stubEnv("NODE_ENV", "production");
    expect((await day(addDays(pacificDateKey(), 1))).status).toBe(404);
    expect((await day(addDays(LAUNCH_DATE, -1))).status).toBe(404);
    expect((await day("not-a-date")).status).toBe(404);
  });

  it("caches today briefly and past days long", async () => {
    vi.stubEnv("CONTENT_SOURCE", "local");
    const today = pacificDateKey();
    if (today > LAUNCH_DATE) expect((await day(LAUNCH_DATE)).headers.get("cache-control")).toContain("s-maxage=86400");
    expect((await day(today)).headers.get("cache-control")).toContain("s-maxage=300");
  });
});
