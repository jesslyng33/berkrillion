import "server-only";
import { dayPrompts } from "@/lib/content/server";
import type { PromptInfo } from "./responses";

/**
 * A day's prompts as the admin pages show them: id, text, category, in play order. Never the answers. Returns []
 * when the prompt bank can't be read, so the pages still show what players typed (keyed by prompt id).
 */
export async function promptInfoFor(date: string): Promise<PromptInfo[]> {
  try {
    const prompts = await dayPrompts(date);
    return prompts.map((p) => ({ id: p.id, text: p.text, category: p.category }));
  } catch (err) {
    console.error("[berkrillion] admin: couldn't read the prompts for", date, err);
    return [];
  }
}
