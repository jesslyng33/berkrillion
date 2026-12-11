/**
 * Wikidata SPARQL. A spec's query must select ?item and ?itemLabel, and may select
 * ?article (English Wikipedia URL) and ?alias (one row per alias).
 */
import { fetchJson } from "../http";
import { norm, uniq } from "../text";
import type { Candidate } from "../types";

const ENDPOINT = "https://query.wikidata.org/sparql";

interface Binding {
  [v: string]: { value: string } | undefined;
}

/** Pure: SPARQL JSON → candidates, one per item. Items without an English label are skipped. */
export function parseSparql(json: { results?: { bindings?: Binding[] } }): Candidate[] {
  const byItem = new Map<string, Candidate>();
  for (const b of json.results?.bindings ?? []) {
    const item = b.item?.value;
    const label = b.itemLabel?.value?.trim();
    if (!item || !label || /^Q\d+$/.test(label)) continue;
    const qid = item.split("/").pop()!;
    const article = b.article?.value;
    const alias = b.alias?.value?.trim();
    const cur =
      byItem.get(qid) ??
      byItem
        .set(qid, {
          name: label,
          aliases: [],
          ids: { wikidata: qid, wikipedia: article ? decodeURIComponent(article.split("/wiki/")[1] ?? "").replace(/_/g, " ") : undefined },
          attrs: { fromWikidataQuery: 1 },
          sourceUrl: article ?? item,
        })
        .get(qid)!;
    if (alias && norm(alias) !== norm(cur.name)) cur.aliases = uniq([...cur.aliases, alias]);
  }
  return [...byItem.values()];
}

export async function wikidata(query: string): Promise<Candidate[]> {
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`;
  const json = await fetchJson<{ results: { bindings: Binding[] } }>(url, {
    headers: { accept: "application/sparql-results+json" },
    ttlDays: 30,
  });
  return parseSparql(json);
}
