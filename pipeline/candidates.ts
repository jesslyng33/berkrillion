/** Combining candidates from several sources into one list. */
import { norm, uniq } from "./text";
import { readUpcoming } from "./answers-store";
import type { Candidate, StoredAnswer } from "./types";

const defined = (o: Candidate["ids"]) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Candidate["ids"];

/**
 * Pure: the same thing from several sources (or OSM chains) → one candidate. Two candidates are the same when
 * their normalized names match OR they share a Wikidata or Wikipedia id ("Fisherman's Wharf" from OSM and
 * "Fisherman's Wharf, San Francisco" from Wikipedia); the other name becomes an alias.
 */
export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const out: Candidate[] = [];
  const byKey = new Map<string, Candidate>();
  const keys = (c: Candidate) =>
    [`name:${norm(c.name)}`, c.ids.wikidata && `qid:${c.ids.wikidata}`, c.ids.wikipedia && `wp:${c.ids.wikipedia}`].filter(Boolean) as string[];
  for (const c of lists.flat()) {
    const cur = keys(c).map((k) => byKey.get(k)).find(Boolean);
    if (!cur) {
      const fresh = { ...c, aliases: [...c.aliases], ids: { ...c.ids }, attrs: { ...c.attrs } };
      out.push(fresh);
      keys(fresh).forEach((k) => byKey.set(k, fresh));
      continue;
    }
    cur.aliases = uniq([...cur.aliases, ...c.aliases, ...(norm(c.name) !== norm(cur.name) ? [c.name] : [])]);
    cur.ids = { ...defined(c.ids), ...defined(cur.ids) };
    cur.attrs = { ...c.attrs, ...cur.attrs };
    keys(cur).forEach((k) => byKey.has(k) || byKey.set(k, cur));
  }
  return out;
}

const WIKI_SOURCE = /^https:\/\/en\.wikipedia\.org\/wiki\/([^#?]+)/;

/**
 * Existing answers that match no candidate, as candidates of their own. Their article is their Wikipedia source link,
 * or else a page titled like the answer: callers must check such guesses (relevantArticles) before trusting them.
 */
export function unscoredAnswers(before: StoredAnswer[], found: Candidate[], options: { guessTitles?: boolean } = {}): Candidate[] {
  const known = new Set(found.flatMap((c) => [c.name, ...c.aliases].map(norm)));
  return before
    .filter((a) => ![a.name, ...(a.aliases ?? [])].some((n) => known.has(norm(n))))
    .map((a) => {
      const title = a.source?.match(WIKI_SOURCE)?.[1];
      return {
        name: a.name,
        aliases: [],
        ids: title ? { wikipedia: decodeURIComponent(title).replace(/_/g, " ") } : options.guessTitles ? { wikipedia: a.name } : {},
        attrs: {},
        ...(a.source ? { sourceUrl: a.source } : {}),
      };
    });
}

/** Pure: stored answers → candidates (name, aliases and source carried over; tiers are left to the target prompt). */
export function answersAsCandidates(answers: StoredAnswer[]): Candidate[] {
  return answers.map((a) => ({ name: a.name, aliases: [...(a.aliases ?? [])], ids: {}, attrs: {}, ...(a.source ? { sourceUrl: a.source } : {}) }));
}

/**
 * Another upcoming prompt's answers as candidates; `sourcePattern` keeps only answers whose source URL matches
 * (e.g. only Codebase and Blueprint members out of "Codebase, Blueprint, or Launchpad"). Throws if the prompt is
 * gone, so a typo can't silently add nothing.
 */
export function promptSource(root: string, category: string, promptId: string, sourcePattern?: string): Candidate[] {
  const answers = readUpcoming(root, category, promptId);
  if (!answers) throw new Error(`prompt source ${promptId} is not in answers/upcoming/${category}.json`);
  const keep = sourcePattern ? new RegExp(sourcePattern, "i") : null;
  return answersAsCandidates(keep ? answers.filter((a) => keep.test(a.source ?? "")) : answers);
}
