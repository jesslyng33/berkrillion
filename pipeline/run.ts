/**
 * Builds answer pools from declarative specs: `npm run data:build [-- --prompt <id> | --category <c>] [--dry]`.
 * For each spec: gather candidates from its sources → compute its signals → tier → merge into the prompt's
 * answers in src/data/answers/upcoming/<category>.json only (via answers-store.ts) → write a report.
 */
import "./env";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorpus } from "./corpus/store";
import { readUpcoming, writePromptAnswers } from "./answers-store";
import { mergeCandidates, promptSource, unscoredAnswers } from "./candidates";
import { httpStats } from "./http";
import { mergePrompt, rebalanceAnswers, type MergeReport } from "./merge";
import { countMentions } from "./signals/mentions";
import { pageviews } from "./signals/pageviews";
import { relevantArticles, sitelinks } from "./signals/wikifame";
import { bartRidership, bartStations } from "./sources/bart";
import { page } from "./sources/page";
import { jsonSource, listSource, wikipediaCategory } from "./sources/structured";
import { overpass } from "./sources/overpass";
import { dropUnmentioned, overture } from "./sources/overture";
import { callink } from "./sources/callink";
import { sitemapPages } from "./sources/sitemap";
import { roleTier, roster } from "./sources/roster";
import { wikidata } from "./sources/wikidata";
import { norm, uniq } from "./text";
import { assignTiers, combine, DEFAULT_CORE_POOL } from "./tier";
import type { Candidate, Scored, SignalName, SourceSpec, Spec, StoredAnswer } from "./types";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SPECS = path.join(ROOT, "pipeline/specs");
const REPORTS = path.join(ROOT, "pipeline/reports");

function loadSpecs(): Spec[] {
  const files: string[] = [];
  const walk = (dir: string) =>
    fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".json") && files.push(path.join(dir, e.name))));
  walk(SPECS);
  return files.map((f) => {
    const spec = JSON.parse(fs.readFileSync(f, "utf8")) as Spec;
    if (!spec.prompt || !spec.category || !Array.isArray(spec.sources) || !spec.signals) throw new Error(`Invalid spec ${f}`);
    return spec;
  });
}

async function gather(source: SourceSpec): Promise<Candidate[]> {
  switch (source.type) {
    case "overpass":
      return overpass({ areaRelation: source.areaRelation, areaWay: source.areaWay }, source.selectors);
    case "overture":
      return overture(source);
    case "callink":
      return callink(source, ROOT);
    case "wikidata":
      return wikidata(source.query);
    case "bart-stations":
      return bartStations();
    case "page": {
      const found = await page(source.url, source.itemPattern, source.render, source.raw);
      const template = source.nameTemplate;
      return template ? found.map((c) => ({ ...c, name: template.replace("$1", c.name) })) : found;
    }
    case "json":
      return jsonSource(source.url, source.itemsPath, source.nameField, source.aliasFields);
    case "wikipedia-category":
      return wikipediaCategory(source.category);
    case "sitemap":
      return sitemapPages(source);
    case "roster":
      return roster(source);
    case "list":
      return listSource(source.items);
    case "prompt":
      return promptSource(ROOT, source.category, source.prompt, source.sourcePattern);
  }
}

let corpusCache: string[] | null = null;
const corpus = () => (corpusCache ??= loadCorpus());

async function computeSignals(spec: Spec, cands: Candidate[]): Promise<{ withSignals: (Candidate & { signals: Partial<Record<SignalName, number>> })[]; notes: string[] }> {
  const notes: string[] = [];
  const values: Partial<Record<SignalName, number[]>> = {};
  for (const name of Object.keys(spec.signals) as SignalName[]) {
    if (name === "pageviews") values.pageviews = await pageviews(cands);
    if (name === "sitelinks") values.sitelinks = await sitelinks(cands);
    if (name === "osm") values.osm = cands.map((c) => Number(c.attrs.tagCount ?? 0) + 2 * (Number(c.attrs.locations ?? 1) - 1));
    if (name === "ridership") {
      const { month, exits } = await bartRidership();
      notes.push(`ridership: BART exits, ${month.slice(0, 4)}-${month.slice(4)}`);
      values.ridership = cands.map((c) => (c.ids.bart ? exits[c.ids.bart] ?? 0 : 0));
    }
    if (name === "mentions") {
      const all = corpus();
      // Common names ("Charlie Moore") also belong to other people: count only documents on the spec's topic.
      const context = spec.mentionContext?.map((t) => ` ${t.toLowerCase()} `);
      const docs = context ? all.filter((d) => context.some((t) => ` ${d} `.includes(t))) : all;
      if (!docs.length) notes.push("mentions: corpus is empty — run `npm run data:corpus` first (signal counted as 0)");
      const { counts, ignored } = countMentions(cands, docs);
      notes.push(`mentions: ${docs.length} corpus documents${context ? ` (of ${all.length}, on topic: ${spec.mentionContext!.join(", ")})` : ""}${ignored.length ? `; ignored as too generic: ${ignored.join(", ")}` : ""}`);
      values.mentions = counts;
    }
  }
  const withSignals = cands.map((c, i) => ({
    ...c,
    signals: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v![i]])) as Partial<Record<SignalName, number>>,
  }));
  return { withSignals, notes };
}

const tierCounts = (answers: StoredAnswer[]) =>
  ["Plankton", "Too Clever", "Schooler", "Rare", "Deep Cut", "One in a Krillion"].map((t) => `${t} ${answers.filter((a) => a.tier === t).length}`).join(" · ");

const fmtSignals = (s: Partial<Record<SignalName, number>>) => Object.entries(s).map(([k, v]) => `${k} ${v}`).join(", ");

function writeReport(spec: Spec, before: StoredAnswer[], after: StoredAnswer[], report: MergeReport, scored: Scored[], notes: string[]): void {
  fs.mkdirSync(REPORTS, { recursive: true });
  const sig = new Map(scored.map((s) => [s.name, s.signals]));
  const lines = [
    `# ${spec.prompt}`,
    "",
    `${spec.description}`,
    "",
    `Generated by \`npm run data:build\` on ${new Date().toISOString().slice(0, 10)}.`,
    "",
    "## Sources and signals",
    ...spec.sources.map((s) => `- ${s.type}${"selectors" in s ? `: ${s.selectors.join(" ")}` : ""}${"url" in s ? `: ${s.url}` : ""}${s.type === "overture" ? `: ${s.categories.join(", ")}${s.locality ? ` in ${s.locality}` : ""}` : ""}`),
    `- weights: ${Object.entries(spec.signals).map(([k, v]) => `${k} ${v}`).join(", ")} · core pool ${spec.corePool ?? DEFAULT_CORE_POOL}`,
    ...notes.map((n) => `- ${n}`),
    "",
    "## Totals",
    `- before: ${before.length} answers (${tierCounts(before)})`,
    `- after: ${after.length} answers (${tierCounts(after)})`,
    `- candidates from sources: ${scored.length} · added ${report.added.length} · re-tiered ${report.retiered.length} · kept curated ${report.frozen.length} · kept (not in sources) ${report.notInSources.length}`,
    "",
    "## Added (most obvious first)",
    ...report.added.map((a) => `- ${a.name} → ${a.tier} (score ${a.score}; ${fmtSignals(sig.get(a.name) ?? {})})`),
    "",
    "## Re-tiered",
    ...report.retiered.map((r) => `- ${r.name}: ${r.from} → ${r.to} (score ${r.score})`),
    "",
    "## Kept as-is: not found in the sources (check these by hand)",
    ...report.notInSources.map((n) => `- ${n}`),
    "",
    "## Every candidate, most obvious first",
    "| # | Candidate | Tier after | Score | Signals |",
    "|---|---|---|---|---|",
    ...[...scored]
      .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name))
      .map((c, i) => `| ${i + 1} | ${c.name} | ${after.find((a) => norm(a.name) === norm(c.name))?.tier ?? "(merged/excluded)"} | ${c.score} | ${fmtSignals(c.signals)} |`),
    "",
  ];
  fs.writeFileSync(path.join(REPORTS, `${spec.prompt}.md`), lines.join("\n"));
}

/**
 * Give each candidate the curated aliases of the existing answer it matches, so signals count the names
 * students actually use ("blue bottle", not only OSM's "Blue Bottle Coffee").
 */
function withCuratedAliases(cands: Candidate[], existing: StoredAnswer[]): Candidate[] {
  const byKey = new Map<string, StoredAnswer>();
  for (const a of existing) for (const k of [a.name, ...(a.aliases ?? [])].map(norm)) if (k && !byKey.has(k)) byKey.set(k, a);
  return cands.map((c) => {
    const match = [c.name, ...c.aliases].map((k) => byKey.get(norm(k))).find(Boolean);
    if (!match) return c;
    const extra = [match.name, ...(match.aliases ?? [])].filter((n) => norm(n) !== norm(c.name));
    return { ...c, aliases: uniq([...c.aliases, ...extra]) };
  });
}

async function runSpec(spec: Spec, dry: boolean): Promise<string> {
  // Only prompts still in answers/upcoming/ are built; used (already asked) prompts are history.
  const before = readUpcoming(ROOT, spec.category, spec.prompt);
  if (!before) return `${spec.prompt}: skipped (already used, or not in answers/upcoming/${spec.category}.json)`;

  // Sources fail independently (a 404'd page shouldn't sink the spec); the merge keeps existing answers anyway.
  const lists: Candidate[][] = [];
  const confirmed = new Set<string>(); // names a source other than Overture found (see minMentions)
  const sourceErrors: string[] = [];
  const pinSources = spec.sources.filter((x): x is Extract<SourceSpec, { type: "list" }> => x.type === "list" && x.pins === true);
  for (const source of spec.sources) {
    if (source.type === "list" && source.pins === true) continue; // applied below, never adds answers
    try {
      const got = await gather(source);
      lists.push(got);
      if (source.type !== "overture") for (const c of got) for (const n of [c.name, ...c.aliases]) confirmed.add(norm(n));
    } catch (err) {
      sourceErrors.push(`source ${source.type}${"url" in source ? ` ${source.url}` : ""} failed: ${(err as Error).message}`);
    }
  }
  if (!lists.length) throw new Error(`every source failed — ${sourceErrors.join("; ")}`);
  const exclude = new Set((spec.exclude ?? []).map(norm));
  const found = mergeCandidates(lists).filter((c) => !exclude.has(norm(c.name)));
  // Sources that "succeed" with nothing (every page 404'd, a site redesign) must not re-tier a filled prompt.
  if (!found.length && before.length) throw new Error(`sources returned no candidates — ${sourceErrors.join("; ") || "check the spec's URLs and patterns"}`);
  // demoteUnseen judges every answer by its signals, so existing answers no source returns are scored too
  // (from their own Wikipedia source link) instead of dropping straight to Deep Cut.
  // Guessing an article from a bare name is only safe when the article check (spec.relevance) vets the guess.
  const withUnseen = spec.demoteUnseen ? [...found, ...unscoredAnswers(before, found, { guessTitles: Boolean(spec.relevance?.length) })] : found;
  // Roster prompts: a person's role is the best evidence of how well known they are (a spec pin still wins).
  // Only a president/officer role pins a tier; plain members keep a curated tier or get the signals' (Deep Cut).
  const merged = spec.roleTiers
    ? withUnseen.map((c) => {
        const byRole = roleTier(typeof c.attrs.role === "string" ? c.attrs.role : undefined);
        return c.attrs.tier || byRole === "Deep Cut" ? c : { ...c, attrs: { ...c.attrs, tier: byRole } };
      })
    : withUnseen;
  // Pins only set the tier of candidates the real sources found; an unmatched pin is a warning, never a new answer.
  const pinWarnings: string[] = [];
  for (const item of pinSources.flatMap((x) => x.items)) {
    const hit = merged.find((c) => [c.name, ...c.aliases].some((n) => norm(n) === norm(item.name)));
    if (!hit) pinWarnings.push(`pin "${item.name}" matched no candidate`);
    else {
      if (item.tier) hit.attrs = { ...hit.attrs, tier: item.tier };
      if (item.aliases?.length) hit.aliases = uniq([...hit.aliases, ...item.aliases]);
    }
  }
  const cands = withCuratedAliases(merged, before);
  const checked = spec.relevance ? await relevantArticles(cands, spec.relevance) : { cands, dropped: [] };
  const relevanceNotes = checked.dropped.length ? [`article check: dropped the Wikipedia link of ${checked.dropped.join(", ")} (disambiguation page or not about Berkeley/Cal)`] : [];
  const { withSignals: allSignals, notes: signalNotes } = await computeSignals(spec, checked.cands);
  // Overture's minMentions: a storefront only Overture knows, that nobody mentions, isn't added.
  const minMentions = Math.max(0, ...spec.sources.map((x) => (x.type === "overture" ? (x.minMentions ?? 0) : 0)));
  for (const a of before) for (const n of [a.name, ...(a.aliases ?? [])]) confirmed.add(norm(n));
  const { kept: withSignals, dropped: unmentioned } = minMentions ? dropUnmentioned(allSignals, confirmed, minMentions) : { kept: allSignals, dropped: [] };
  const mentionNotes = unmentioned.length ? [`overture: skipped ${unmentioned.length} place(s) only Overture found with under ${minMentions} mention(s): ${unmentioned.join(", ")}`] : [];
  const notes = [...sourceErrors.map((e) => `WARNING ${e}`), ...pinWarnings.map((w) => `WARNING ${w}`), ...relevanceNotes, ...signalNotes, ...mentionNotes];
  const scored = combine(withSignals, spec.signals);
  const tiers = assignTiers(scored, spec.corePool ?? DEFAULT_CORE_POOL);

  // Curated tiers are kept unless the spec opts in: only strong, direct signals should move existing answers.
  const merged0 = mergePrompt(before, scored, tiers, { retier: spec.retier === true, demoteUnseen: spec.demoteUnseen === true });
  // Whole-pool distribution: Deep Cut is the smallest bucket, never the default for everything past the top 60.
  const scoreByName = new Map(scored.map((c) => [norm(c.name), c.score]));
  // A tier pinned in the spec (or by a member's role) is a deliberate decision: the rebalance works around it.
  const pinned = new Set(scored.filter((c) => typeof c.attrs.tier === "string" && c.attrs.tier).flatMap((c) => [c.name, ...c.aliases].map(norm)));
  const answers = rebalanceAnswers(merged0.answers, (a) => scoreByName.get(norm(a.name)) ?? 0, (a) => pinned.has(norm(a.name)));
  const report = merged0.report;
  writeReport(spec, before, answers, report, scored, notes);
  if (!dry) {
    // Re-reads the file at write time and replaces only this prompt (see answers-store.ts).
    const result = writePromptAnswers(ROOT, spec.category, spec.prompt, answers, before);
    if (result !== "written") return `${spec.prompt}: NOT written (${result}: the prompt was archived, removed or edited while this run was going; run it again)`;
  }
  const warn = sourceErrors.length ? ` · ${sourceErrors.length} source(s) failed, see report` : "";
  return `${spec.prompt}: ${cands.length} candidates → ${before.length} → ${answers.length} answers (+${report.added.length}, ${report.retiered.length} re-tiered)${warn}`;
}

async function main(): Promise<void> {
  const arg = (flag: string) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);
  const prompt = arg("--prompt");
  const category = arg("--category");
  const dry = process.argv.includes("--dry");
  const specs = loadSpecs().filter((s) => (!prompt || s.prompt === prompt) && (!category || s.category === category));
  if (!specs.length) throw new Error("No specs matched.");
  for (const spec of specs) {
    try {
      console.log(await runSpec(spec, dry));
    } catch (err) {
      console.error(`${spec.prompt}: FAILED — ${(err as Error).message}`);
      process.exitCode = 1;
    }
  }
  console.log(`http: ${httpStats.network} network, ${httpStats.cached} cached${dry ? " · dry run, answers not written" : ""}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
