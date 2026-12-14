import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prompt } from "@/data/schema";
import { LAUNCH_DATE } from "@/lib/daily/calendar";

/** The route's database: a fake whose runs query answers with `rows`, and which records every query it gets. */
const state = vi.hoisted(() => ({ rows: [] as { player_id: string }[], queries: 0, contains: [] as unknown[] }));
vi.mock("@/lib/leaderboard/server", () => ({
  supabaseServer: () => {
    const chain: Record<string, unknown> = {};
    chain.from = () => {
      state.queries++;
      return chain;
    };
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.filter = (_col: string, _op: string, v: string) => {
      state.contains.push(JSON.parse(v));
      return chain;
    };
    chain.limit = async () => ({ data: state.rows, error: null });
    // No same_answer_count function in this fake, so the route takes the row-counting fallback these tests check.
    chain.rpc = async () => ({ data: null, error: { message: "function not found" } });
    return chain;
  },
}));

/** A made-up question, so these tests run on any checkout (the real answers live in Supabase). */
const plain: Prompt = {
  id: "test-berkeley-building",
  category: "location",
  pack: "lore",
  text: "Name a Berkeley building",
  live: false,
  entities: [
    { name: "Senior Hall", pts: 100, note: "Redwood log cabin", aliases: [] },
    { name: "Sather Tower", pts: 10, note: "The Campanile", aliases: ["campanile"] },
    { name: "Dwinelle Hall", pts: 10, note: "The maze", aliases: [] },
  ],
};
vi.mock("@/lib/content/server", () => ({
  ContentUnavailableError: class extends Error {},
  dayPrompts: async () => [plain],
}));

const { POST: judge } = await import("./route");

let ipSeq = 0;
const post = (body: unknown) =>
  judge(new Request("http://test/api/judge", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${++ipSeq}` }, body: JSON.stringify(body) }));

const ME = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";
afterEach(() => {
  state.rows = [];
  state.queries = 0;
  state.contains = [];
});

describe("POST /api/judge: same-answer count", () => {
  // The fallback logs a warning when the rpc is missing; keep test output quiet.
  beforeAll(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("adds how many other players gave the same answer, leaving out the asker", async () => {
    state.rows = [{ player_id: A }, { player_id: B }, { player_id: A }, { player_id: ME }];
    const e = plain.entities[0];
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: e.name, playerId: ME })).json();
    expect(body).toEqual({ kind: "match", name: e.name, pts: e.pts, note: e.note, via: "bank", others: 2 });
    // Counted by the canonical matched name, not what was typed.
    expect(state.contains).toEqual([[{ promptId: plain.id, matched: e.name }]]);
  });

  it("counts by the canonical name even when the guess is typed differently", async () => {
    state.rows = [{ player_id: A }];
    const e = plain.entities[0];
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: `  ${e.name.toLowerCase()}  `, playerId: ME })).json();
    expect(body.others).toBe(1);
    expect(state.contains).toEqual([[{ promptId: plain.id, matched: e.name }]]);
  });

  it("still counts without a player id (nobody left out)", async () => {
    state.rows = [{ player_id: A }, { player_id: ME }];
    const e = plain.entities[0];
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: e.name })).json();
    expect(body.others).toBe(2);
  });

  it("never looks up a count for a miss, so counts can't be used to probe for answers", async () => {
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: "qqqq zzzz not a thing", playerId: ME })).json();
    expect(body).toEqual({ kind: "miss" });
    expect(state.queries).toBe(0);
  });

  it("never looks up a count for a near-miss suggestion", async () => {
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: "Dwinele Hal", playerId: ME })).json();
    expect(body.kind).not.toBe("miss");
    if (body.kind === "suggest") {
      expect(body.others).toBeUndefined();
      expect(state.queries).toBe(0);
    }
  });

  it("matches an alias and counts it under the canonical name", async () => {
    state.rows = [{ player_id: A }, { player_id: B }];
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: "Campanile", playerId: ME })).json();
    expect(body).toMatchObject({ kind: "match", name: "Sather Tower", others: 2 });
    expect(state.contains).toEqual([[{ promptId: plain.id, matched: "Sather Tower" }]]);
  });

  it("says zero when only the asker has given that answer", async () => {
    state.rows = [{ player_id: ME }];
    const body = await (await post({ date: LAUNCH_DATE, promptId: plain.id, answer: "Senior Hall", playerId: ME })).json();
    expect(body).toMatchObject({ kind: "match", name: "Senior Hall", pts: 100, others: 0 });
  });

  it("rejects a malformed player id", async () => {
    expect((await post({ date: LAUNCH_DATE, promptId: "x", answer: "y", playerId: "not-a-uuid" })).status).toBe(400);
  });
});
