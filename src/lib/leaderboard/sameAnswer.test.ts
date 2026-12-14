import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { answersFilter, countOtherPlayers, sameAnswerCount } from "./sameAnswer";

const ME = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";

type Result = { data: unknown; error: { message: string } | null };

/**
 * A stand-in for Supabase: `rpc` resolves to `rpcResult` (default: the function is missing, so the code falls back),
 * and the query chain records its filters and resolves to `result` (optionally after `delayMs`).
 */
function fakeDb(result: Result, delayMs = 0, rpcResult: Result = { data: null, error: { message: "function not found" } }) {
  const calls: { method: string; args: unknown[] }[] = [];
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "select", "eq", "filter"]) {
    chain[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return chain;
    };
  }
  chain.limit = (...args: unknown[]) => {
    calls.push({ method: "limit", args });
    return new Promise((done) => setTimeout(() => done(result), delayMs));
  };
  chain.rpc = (...args: unknown[]) => {
    calls.push({ method: "rpc", args });
    return new Promise((done) => setTimeout(() => done(rpcResult), delayMs));
  };
  return { db: chain as unknown as SupabaseClient, calls };
}

describe("countOtherPlayers", () => {
  it("counts each player once, however many runs they saved", () => {
    expect(countOtherPlayers([{ player_id: A }, { player_id: A }, { player_id: B }], null)).toBe(2);
  });
  it("leaves out the asking player", () => {
    expect(countOtherPlayers([{ player_id: ME }, { player_id: A }, { player_id: ME }], ME)).toBe(1);
  });
  it("is zero with no rows, or only the asking player's", () => {
    expect(countOtherPlayers([], ME)).toBe(0);
    expect(countOtherPlayers([{ player_id: ME }], ME)).toBe(0);
  });
});

describe("answersFilter", () => {
  it("is valid JSON for a one-element array (what Postgres jsonb @> needs), with quotes escaped", () => {
    const f = answersFilter("p-1", 'Joe\'s "Cafe"');
    expect(f.startsWith("[{")).toBe(true);
    expect(JSON.parse(f)).toEqual([{ promptId: "p-1", matched: 'Joe\'s "Cafe"' }]);
  });
});

describe("sameAnswerCount", () => {
  const q = { date: "2026-12-14", promptId: "location-berkeley-building", name: "Senior Hall", playerId: ME };

  it("returns null with no database", async () => {
    expect(await sameAnswerCount(null, q)).toBeNull();
  });

  it("uses the database's same_answer_count when it's there, without fetching any rows", async () => {
    const { db, calls } = fakeDb({ data: [], error: null }, 0, { data: 7, error: null });
    expect(await sameAnswerCount(db, q)).toBe(7);
    expect(calls).toContainEqual({
      method: "rpc",
      args: ["same_answer_count", { p_date: q.date, p_prompt: q.promptId, p_name: q.name, p_player: ME }],
    });
    expect(calls.some((c) => c.method === "from")).toBe(false);
  });

  it("falls back to counting distinct other players from that day's runs when the function is missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, calls } = fakeDb({ data: [{ player_id: A }, { player_id: B }, { player_id: A }, { player_id: ME }], error: null });
    expect(await sameAnswerCount(db, q)).toBe(2);
    expect(calls).toContainEqual({ method: "from", args: ["runs"] });
    expect(calls).toContainEqual({ method: "eq", args: ["date", q.date] });
    expect(calls).toContainEqual({ method: "filter", args: ["answers", "cs", answersFilter(q.promptId, q.name)] });
    warn.mockRestore();
  });

  it("returns null when the query fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db } = fakeDb({ data: null, error: { message: "boom" } });
    expect(await sameAnswerCount(db, q)).toBeNull();
    warn.mockRestore();
  });

  it("gives up (null) rather than hold up the verdict when the database is slow", async () => {
    const { db } = fakeDb({ data: [{ player_id: A }], error: null }, 200);
    const started = Date.now();
    expect(await sameAnswerCount(db, q, 20)).toBeNull();
    expect(Date.now() - started).toBeLessThan(150);
  });

  it("returns null when the query throws", async () => {
    const db = { rpc: () => { throw new Error("network"); }, from: () => { throw new Error("network"); } } as unknown as SupabaseClient;
    expect(await sameAnswerCount(db, q)).toBeNull();
  });
});
