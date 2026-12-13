import { afterEach, describe, expect, it, vi } from "vitest";
import { judgeGuessRemote } from "./client";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const miss = { kind: "miss" };

describe("judgeGuessRemote", () => {
  it("returns the verdict from one try", async () => {
    const fetch = vi.fn().mockResolvedValue(json(miss));
    vi.stubGlobal("fetch", fetch);
    expect(await judgeGuessRemote("2026-12-13", "p", "x")).toEqual(miss);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tries once more after a network blip", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(json({ kind: "suggest", name: "Sharetea" }));
    vi.stubGlobal("fetch", fetch);
    expect(await judgeGuessRemote("2026-12-13", "p", "sharete")).toEqual({ kind: "suggest", name: "Sharetea" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("tries once more after a server error", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({ error: "x" }, 503)).mockResolvedValueOnce(json(miss));
    vi.stubGlobal("fetch", fetch);
    expect(await judgeGuessRemote("2026-12-13", "p", "x")).toEqual(miss);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry a rate limit or a bad request", async () => {
    for (const status of [429, 400, 404]) {
      const fetch = vi.fn().mockResolvedValue(json({ error: "x" }, status));
      vi.stubGlobal("fetch", fetch);
      expect(await judgeGuessRemote("2026-12-13", "p", "x")).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("gives up after two failures (never a miss)", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("network"));
    vi.stubGlobal("fetch", fetch);
    expect(await judgeGuessRemote("2026-12-13", "p", "hidden cafe")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
