import { afterEach, describe, expect, it, vi } from "vitest";
import { judgeGuessRemote } from "./client";

const match = { kind: "match", name: "Senior Hall", pts: 100, note: "", via: "bank" };

function stubFetch(body: unknown) {
  const calls: { body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    calls.push({ body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

function stubStorage(store: Record<string, string> | "blocked") {
  vi.stubGlobal(
    "localStorage",
    store === "blocked"
      ? { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } }
      : { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("judgeGuessRemote: same-answer count", () => {
  it("passes the count through", async () => {
    stubStorage({});
    stubFetch({ ...match, others: 7 });
    expect(await judgeGuessRemote("2026-12-14", "p", "senior hall")).toEqual({ ...match, others: 7 });
  });

  it("still accepts a verdict without a count (older server) or with a null one", async () => {
    stubStorage({});
    stubFetch(match);
    expect(await judgeGuessRemote("2026-12-14", "p", "x")).toEqual(match);
    stubFetch({ ...match, others: null });
    expect(await judgeGuessRemote("2026-12-14", "p", "x")).toEqual({ ...match, others: null });
  });

  it("rejects a malformed count rather than show nonsense", async () => {
    stubStorage({});
    for (const others of [-1, 1.5, "3"]) {
      stubFetch({ ...match, others });
      expect(await judgeGuessRemote("2026-12-14", "p", "x")).toBeNull();
    }
  });

  it("sends this browser's player id so the count leaves the player out", async () => {
    const store: Record<string, string> = {};
    stubStorage(store);
    const calls = stubFetch(match);
    await judgeGuessRemote("2026-12-14", "p", "x");
    await judgeGuessRemote("2026-12-14", "p", "y");
    expect(calls[0].body.playerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1].body.playerId).toBe(calls[0].body.playerId);
  });

  it("still judges when storage is blocked, just without a player id", async () => {
    stubStorage("blocked");
    const calls = stubFetch({ ...match, others: 2 });
    expect(await judgeGuessRemote("2026-12-14", "p", "x")).toEqual({ ...match, others: 2 });
    expect(calls[0].body.playerId).toBeUndefined();
  });
});
