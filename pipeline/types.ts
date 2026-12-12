/** Shared types for the data pipeline. */

/** One possible answer found by a source adapter, before it is scored. */
export interface Candidate {
  name: string;
  aliases: string[];
  ids: { wikidata?: string; wikipedia?: string; osm?: string; bart?: string; overture?: string };
  /** Facts used by signals (e.g. OSM tag count, number of locations). */
  attrs: Record<string, number | string>;
  /** A URL that confirms the candidate exists. */
  sourceUrl?: string;
}

export type SignalName = "pageviews" | "osm" | "mentions" | "ridership" | "sitelinks";

export interface Scored extends Candidate {
  signals: Partial<Record<SignalName, number>>;
  /** Combined 0–1 popularity score (higher = more obvious). */
  score: number;
}

export type SourceSpec =
  /**
   * OpenStreetMap places. `areaRelation` = an OSM relation id (a city: Berkeley 2833528). `areaWay` = an OSM way id
   * for a closed outline (e.g. the UC Berkeley campus polygon). Give exactly one.
   */
  | { type: "overpass"; areaRelation?: number; areaWay?: number; selectors: string[]; source?: string }
  /** Overture Maps places (open, fuller than OSM for small shops). See sources/overture.ts. */
  | ({ type: "overture" } & import("./sources/overture").OvertureSpec)
  /** Registered student orgs from a saved CalLink export, filtered by CalLink category. See sources/callink.ts. */
  | ({ type: "callink" } & import("./sources/callink").CallinkSpec)
  | { type: "wikidata"; query: string; source?: string }
  | { type: "bart-stations" }
  /** Any page; `render: true` uses Firecrawl for JavaScript-heavy pages. Regex group 1 = name, group 2 = alias. */
  /** `nameTemplate` rewrites each name, "$1" = the captured name (e.g. "CS $1" turns "61A" into "CS 61A"). */
  | { type: "page"; url: string; itemPattern: string; render?: boolean; raw?: boolean; nameTemplate?: string }
  /** Any JSON API: items at `itemsPath`, name (and optional aliases) at dotted paths inside each item. */
  | { type: "json"; url: string; itemsPath: string; nameField: string; aliasFields?: string[] }
  /** Every article in an English Wikipedia category (keeps the title for pageviews). */
  | { type: "wikipedia-category"; category: string }
  /** Every page of a site's sitemap matching `urlPattern`, one candidate per page. See sources/sitemap.ts. */
  | ({ type: "sitemap" } & import("./sources/sitemap").SitemapSpec)
  /** Names and roles from an org's own public roster pages, via Firecrawl. See sources/roster.ts. */
  | ({ type: "roster" } & import("./sources/roster").RosterSpec)
  /** Hand-curated answers kept in the spec, for prompts no structured source covers. */
  /** Hand-curated answers kept in the spec. `pins: true` marks a list that only pins tiers of answers found elsewhere. */
  /** Every answer of another upcoming prompt (e.g. the BC/DiversaTech/Voyager members inside "person in a consulting club"). */
  | { type: "prompt"; category: string; prompt: string; sourcePattern?: string }
  | { type: "list"; pins?: boolean; items: { name: string; aliases?: string[]; source?: string; wikipedia?: string; tier?: TierName }[] };

export type TierName = "One in a Krillion" | "Deep Cut" | "Rare" | "Schooler" | "Too Clever" | "Plankton";

export interface Spec {
  prompt: string;
  category: string;
  description: string;
  sources: SourceSpec[];
  /** Signal weights; only listed signals are computed. */
  signals: Partial<Record<SignalName, number>>;
  /** The top-N candidates are spread across tiers by the distribution; everything below is Deep Cut. */
  corePool?: number;
  /** Normalized names to leave out (wrong or off-prompt results the sources return). */
  exclude?: string[];
  /**
   * true: re-tier existing answers from the signals (use only with a strong, direct signal such as BART ridership
   * or pageviews for famous people). Default: keep existing tiers and only tier NEW answers from the signals.
   */
  retier?: boolean;
  /**
   * Berkeley/Cal Wikipedia articles (titles) an answer's article must link to for its pageviews and sitelinks to
   * count. Guards hand-listed people against a same-name article; Wikidata-query results pass.
   */
  relevance?: string[];
  /** Only corpus documents containing one of these words count for `mentions` (e.g. ["basketball"]). */
  mentionContext?: string[];
  /** With retier: answers with no signal at all (or no longer in any source) become Deep Cut. See merge.ts. */
  demoteUnseen?: boolean;
  /** Roster prompts: tier people by their listed role (president → Schooler, officers → Rare, members → Deep Cut). */
  roleTiers?: boolean;
}

/** An answer as stored in src/data/answers/<category>.json. */
export interface StoredAnswer {
  name: string;
  tier: string;
  aliases?: string[];
  note?: string;
  source?: string;
  website?: string;
  /** Hand-curated: the pipeline never changes this answer. */
  locked?: boolean;
  /** Last measured signals, for transparency. */
  signals?: Partial<Record<SignalName, number>>;
}
