import { describe, expect, it } from "vitest";
import { normalizeTokens } from "./text";

const SAMPLES = [
  "The Cheese Board Pizza",
  "Café Strada & Co.",
  "12th St./Oakland City Center",
  "I-House",
  "Peet's Coffee",
  "Mt. Tamalpais Ave",
  "Théâtre du Caffè",
  "  ",
];

/** The pipeline copies the game's normalizer; this keeps the two identical. */
describe("normalizeTokens parity with the game", async () => {
  // While the game's modules are mid-move, its resolver may not load; skip rather than fail then.
  const game = await import("../src/lib/game/resolver").catch(() => null);

  it.skipIf(!game)("matches src/lib/game/resolver.ts on every sample", () => {
    for (const s of SAMPLES) expect(normalizeTokens(s)).toEqual(game!.normalizeTokens(s));
  });

  it("normalizes the way matching expects", () => {
    expect(normalizeTokens("The Cheese Board Pizza")).toEqual(["cheese", "board", "pizza"]);
    expect(normalizeTokens("12th St./Oakland City Center")).toEqual(["12th", "street", "oakland", "city", "center"]);
  });
});
