import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchText, httpStats } from "./http";

afterEach(() => vi.unstubAllGlobals());

describe("fetchText cache", () => {
  it("hits the network once, then serves identical bytes from disk", async () => {
    const url = `https://cache-test.invalid/${Date.now()}-${Math.random()}`;
    const fetchMock = vi.fn(async () => new Response("hello cache", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const net = httpStats.network;
    const first = await fetchText(url);
    const second = await fetchText(url);
    expect(first).toBe("hello cache");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(httpStats.network).toBe(net + 1);
  });

  it("never caches a response that fails validation", async () => {
    const url = `https://validate-test.invalid/${Date.now()}`;
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(++calls === 1 ? "<?xml error?>" : '{"ok":true}', { status: 200 })));
    await expect(fetchJson(url)).rejects.toThrow(/Invalid response/);
    expect(await fetchJson(url)).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it("retries a 429 and then succeeds", async () => {
    const url = `https://retry-test.invalid/${Date.now()}`;
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => (++calls === 1 ? new Response("slow down", { status: 429, headers: { "retry-after": "0.01" } }) : new Response("ok", { status: 200 }))),
    );
    expect(await fetchText(url)).toBe("ok");
    expect(calls).toBe(2);
  });
});
