/**
 * Decides what a submitted guess does:
 * - match: an exact name/alias (or a simple variant like "wheeler" for Wheeler Hall) — send it.
 * - suggest: a typo-level or near-miss guess — ask "Did you mean X?" and let the player fill it in.
 * - miss: nothing close — clear it and keep trying.
 */
import type { Entity, Prompt } from "@/data/schema";
import { matchLocal } from "./resolver";
import { suggest } from "./suggest";

export type Judgement = { kind: "match"; entity: Entity } | { kind: "suggest"; entity: Entity } | { kind: "miss" };

export function judgeGuess(prompt: Prompt, raw: string): Judgement {
  const typed = raw.trim();
  if (!typed) return { kind: "miss" };
  const local = matchLocal(prompt, typed);
  if (local?.via === "exact") return { kind: "match", entity: local.entity };
  if (local) return { kind: "suggest", entity: local.entity };
  const near = suggest(prompt, typed);
  return near ? { kind: "suggest", entity: near.entity } : { kind: "miss" };
}
