/**
 * Per-question summaries for /admin/responses, like a form's "Responses" tab: for each of a day's prompts, how many
 * answered, which answers scored (most common first), what missed, and every individual response.
 */

export interface ResponseAnswer {
  promptId: string;
  typed: string;
  matched: string | null;
  pts: number;
  via: string;
}

export interface ResponseEntry {
  playerId: string;
  name: string;
  answers: readonly ResponseAnswer[];
}

export interface PromptInfo {
  id: string;
  text: string;
  category: string;
}

export interface ResponseRow {
  playerId: string;
  name: string;
  typed: string;
  matched: string | null;
  pts: number;
  via: string;
}

export interface PromptResponses {
  promptId: string;
  text: string;
  category: string;
  total: number;
  matchedCount: number;
  averagePts: number;
  /** Answers that scored, most picked first. */
  counted: { name: string; count: number; pts: number }[];
  /** Guesses that didn't score, grouped by what was typed (case and spacing ignored), most common first. */
  unmatched: { typed: string; count: number }[];
  responses: ResponseRow[];
}

const BLANK = "(blank)";
const tidy = (typed: string) => typed.trim().replace(/\s+/g, " ");

function countBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, { first: T; count: number }> {
  const out = new Map<string, { first: T; count: number }>();
  for (const item of items) {
    const key = keyOf(item);
    const seen = out.get(key);
    out.set(key, seen ? { ...seen, count: seen.count + 1 } : { first: item, count: 1 });
  }
  return out;
}

function summarizeOne(prompt: PromptInfo, responses: ResponseRow[]): PromptResponses {
  const hits = responses.filter((r) => r.matched);
  const misses = responses.filter((r) => !r.matched);
  const counted = [...countBy(hits, (r) => r.matched as string).values()]
    .map(({ first, count }) => ({ name: first.matched as string, count, pts: first.pts }))
    .sort((a, b) => b.count - a.count || b.pts - a.pts || a.name.localeCompare(b.name));
  const unmatched = [...countBy(misses, (r) => tidy(r.typed).toLowerCase()).values()]
    .map(({ first, count }) => ({ typed: tidy(first.typed) || BLANK, count }))
    .sort((a, b) => b.count - a.count || a.typed.localeCompare(b.typed));
  const totalPts = responses.reduce((sum, r) => sum + r.pts, 0);
  return {
    promptId: prompt.id,
    text: prompt.text,
    category: prompt.category,
    total: responses.length,
    matchedCount: hits.length,
    averagePts: responses.length ? Math.round(totalPts / responses.length) : 0,
    counted,
    unmatched,
    responses,
  };
}

/** One section per prompt: the day's prompts in order, then any other prompt ids found in the answers. */
export function summarizeResponses(prompts: readonly PromptInfo[], entries: readonly ResponseEntry[]): PromptResponses[] {
  const byPrompt = new Map<string, ResponseRow[]>();
  for (const e of entries) {
    for (const a of e.answers) {
      const row = { playerId: e.playerId, name: e.name, typed: a.typed, matched: a.matched, pts: a.pts, via: a.via };
      byPrompt.set(a.promptId, [...(byPrompt.get(a.promptId) ?? []), row]);
    }
  }
  const known = new Set(prompts.map((p) => p.id));
  const extra = [...byPrompt.keys()].filter((id) => !known.has(id)).map((id) => ({ id, text: id, category: "" }));
  return [...prompts, ...extra].map((p) => summarizeOne(p, byPrompt.get(p.id) ?? []));
}
