/**
 * People listed on an organization's OWN public website (member / officer / team pages), via Firecrawl:
 * 1. map the site and pick pages whose URL or title looks like a roster (members, brothers, sisters, team, officers…)
 * 2. scrape each with Firecrawl's JSON extraction, asking only for each person's name and role
 * Only names and roles are kept: never emails, photos, handles, majors, years or links. Third-party sites
 * (social media, LinkedIn, directories) are never used; the spec names the org's own site.
 * All calls go through the HTTP cache, so reruns cost no Firecrawl credits.
 */
import { fetchJson } from "../http";
import { norm } from "../text";
import type { Candidate } from "../types";

const API = "https://api.firecrawl.dev/v2";
const ROSTER_WORDS = /(member|brother|sister|roster|team|people|officer|exec|leadership|board|cabinet|meet|who-we-are|about-us|actives|class|chapter)/i;
const SKIP_WORDS = /(alumni-network|donate|blog|news|event|calendar|apply|recruit|rush|contact|login|privacy|sponsor|firm|partner|compan|employ|placement)/i;
const MAX_PAGES = 3;
/** Words that make a "name" a heading or a group instead of a person. */
const NOT_A_PERSON = new Set(["board", "team", "executive", "committee", "chapter", "council", "members", "member", "officers", "leadership", "alumni", "class", "staff", "cabinet", "fraternity", "sorority", "club", "berkeley", "university", "the", "of", "and",
  "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu", "nu", "xi", "omicron", "pi", "rho",
  "sigma", "tau", "upsilon", "phi", "chi", "psi", "omega"]);

export interface RosterSpec {
  /** The org's own site (home page). */
  site: string;
  /** The org's name, kept on each answer as its group. */
  org: string;
  /** Exact roster pages to use instead of mapping the site. */
  pages?: string[];
  /** Milliseconds to let the page render (embedded galleries load late). Default 3000. */
  waitFor?: number;
}

export interface Person {
  name: string;
  role?: string;
  /** A nickname written in quotes inside the listed name. */
  nickname?: string;
}

const PROMPT =
  "List every person named on this page as a current member, officer, executive, or team member of the organization. " +
  "Return only their full name and their role or position if one is shown (otherwise an empty role). " +
  "Do not include alumni advisors, sponsors, companies, or anything that is not a person's name.";

const SCHEMA = {
  type: "object",
  properties: {
    people: {
      type: "array",
      items: { type: "object", properties: { name: { type: "string" }, role: { type: "string" } }, required: ["name"] },
    },
  },
  required: ["people"],
};

function key(): string {
  const k = process.env.FIRECRAWL_API_KEY;
  if (!k) throw new Error("FIRECRAWL_API_KEY missing in .env.local");
  return k;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  return fetchJson<T>(`${API}/${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" },
    ttlDays: 30,
  });
}

/** Pure: a site's mapped links → the likely roster pages on that same site, best first. */
export function rosterPages(site: string, links: { url: string; title?: string }[]): string[] {
  const host = new URL(site).host.replace(/^www\./, "");
  const scored = links
    .filter((l) => {
      try {
        return new URL(l.url).host.replace(/^www\./, "") === host;
      } catch {
        return false;
      }
    })
    .map((l) => ({ url: l.url.replace(/#.*$/, ""), text: `${new URL(l.url).pathname} ${l.title ?? ""}` }))
    .filter((l) => ROSTER_WORDS.test(l.text) && !SKIP_WORDS.test(l.text));
  return [...new Set(scored.map((l) => l.url))].slice(0, MAX_PAGES);
}

/** Pure: text squashed to lowercase letters, for "does this name appear on the page" checks. */
const squash = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

/**
 * Pure: only people whose name is really written on the page. LLM extraction invents placeholder names
 * ("John Doe", "Jane Smith") for pages without any; the page text is the proof.
 */
export function onPage(people: Person[], pageText: string): Person[] {
  const text = squash(pageText);
  return people.filter((p) => {
    const name = squash(p.name);
    return name.length >= 4 && text.includes(name);
  });
}

/** Pure: extracted people → clean, de-duplicated people that look like real names. */
export function cleanPeople(people: Person[]): Person[] {
  const seen = new Set<string>();
  const out: Person[] = [];
  for (const p of people) {
    // 'Ji Ye “Aster” Lee' → name "Ji Ye Lee", nickname "Aster".
    const quoted = (p.name ?? "").match(/["“”']([^"“”']+)["“”']/);
    const name = (p.name ?? "").replace(/\s*["“”'][^"“”']+["“”']\s*/g, " ").replace(/\s+/g, " ").trim();
    const words = name.split(" ");
    const looksLikeName =
      words.length >= 2 && words.length <= 5 && /^[\p{Lu}]/u.test(name) && !/[@\d/|:]/.test(name) && !words.some((w) => NOT_A_PERSON.has(w.toLowerCase()));
    if (!looksLikeName || seen.has(norm(name))) continue;
    seen.add(norm(name));
    out.push({ name, role: (p.role ?? "").replace(/\s+/g, " ").trim() || undefined, ...(quoted ? { nickname: quoted[1].trim() } : {}) });
  }
  return out;
}

export async function roster(spec: RosterSpec): Promise<Candidate[]> {
  let pages = spec.pages ?? [];
  if (!pages.length) {
    const map = await post<{ success: boolean; links?: { url: string; title?: string }[] }>("map", { url: spec.site, limit: 200 });
    pages = rosterPages(spec.site, map.links ?? []);
    if (!pages.length) pages = [spec.site];
  }
  const out: Candidate[] = [];
  for (const url of pages) {
    const res = await post<{ success: boolean; data?: { json?: { people?: Person[] }; markdown?: string } }>("scrape", {
      url,
      formats: ["markdown", { type: "json", prompt: PROMPT, schema: SCHEMA }],
      onlyMainContent: false,
      waitFor: spec.waitFor ?? 3000,
    });
    for (const p of cleanPeople(onPage(res.data?.json?.people ?? [], res.data?.markdown ?? ""))) {
      out.push({ name: p.name, aliases: p.nickname ? [p.nickname] : [], ids: {}, attrs: { org: spec.org, ...(p.role ? { role: p.role } : {}) }, sourceUrl: url });
    }
  }
  return out;
}

/**
 * Pure: how COMMON a member is as an answer, from their role. Tiers measure how often players would name someone:
 * a club's president is the person most people know (Plankton, fewest points); its top officers next (Schooler);
 * other titled roles (Rare); plain members are the deep cuts.
 */
export function roleTier(role: string | undefined): "Plankton" | "Schooler" | "Rare" | "Deep Cut" {
  const r = (role ?? "").toLowerCase();
  if (/\b(president|founder|ceo|captain)\b/.test(r) && !/\bvice\b|\bvp\b|past|former/.test(r)) return "Plankton";
  if (/\b(vp|vice|director|chief|head|treasurer|secretary)\b/.test(r)) return "Schooler";
  if (/\b(lead|officer|chair|manager|exec|coordinator|editor|partner|principal|advisor)\b/.test(r)) return "Rare";
  return "Deep Cut";
}
