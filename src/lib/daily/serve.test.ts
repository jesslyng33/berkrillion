import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, LAUNCH_DATE, pacificDateKey } from "./calendar";
import { playablePrompt, playablePrompts, servedPrompt } from "./serve";

afterEach(() => vi.unstubAllEnvs());

describe("what the browser may load", () => {
  it("serves today, not tomorrow, in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const today = pacificDateKey();
    expect(playablePrompts(today)?.length).toBeGreaterThan(0);
    expect(playablePrompts(addDays(today, 1))).toBeNull();
    expect(playablePrompts(addDays(LAUNCH_DATE, -1))).toBeNull();
    expect(playablePrompts("not-a-date")).toBeNull();
  });
  it("only finds a prompt on its own day", () => {
    const [p] = playablePrompts(LAUNCH_DATE)!;
    expect(playablePrompt(LAUNCH_DATE, p.id)?.id).toBe(p.id);
    expect(playablePrompt(LAUNCH_DATE, "made-up-id")).toBeNull();
  });
  it("never sends the answers", () => {
    for (const p of playablePrompts(LAUNCH_DATE)!) expect(servedPrompt(p)).not.toHaveProperty("entities");
  });
});
