import "server-only";
import { labelFits, wikidataQuery } from "@/lib/game/wikidataQuery";

/**
 * Wikidata check: find what the player typed by name, then ask whether it matches the prompt's condition ("studied
 * at Berkeley", "played for the Warriors"). Free and keyless; Wikidata asks clients to send a descriptive User-Agent.
 */

const SEARCH = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";
const HEADERS = { "User-Agent": "Berkrillion/1.0 (Berkeley trivia game; answer checker)", Accept: "application/json" };

interface Found {
  id: string;
  label?: string;
  match?: { text?: string };
}

/** The first item named `typed` (by name or listed alias) that matches `where`, or null. Throws on API errors. */
export async function checkWikidata(where: string, typed: string): Promise<{ id: string; name: string } | null> {
  const url = new URL(SEARCH);
  url.search = new URLSearchParams({ action: "wbsearchentities", search: typed, language: "en", uselang: "en", type: "item", limit: "7", format: "json" }).toString();
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(4000), cache: "no-store" });
  if (!res.ok) throw new Error(`Wikidata search ${res.status}`);
  const found = ((await res.json()) as { search?: Found[] }).search ?? [];
  const named = found.filter((f) => labelFits(typed, [f.label ?? "", f.match?.text ?? ""]));
  if (!named.length) return null;

  const q = await fetch(SPARQL, {
    method: "POST",
    headers: { ...HEADERS, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/sparql-results+json" },
    body: new URLSearchParams({ query: wikidataQuery(where, named.map((f) => f.id)) }),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!q.ok) throw new Error(`Wikidata query ${q.status}`);
  const rows = ((await q.json()) as { results?: { bindings?: { item?: { value?: string } }[] } }).results?.bindings ?? [];
  const linked = new Set(rows.map((r) => r.item?.value?.split("/").pop()));
  const hit = named.find((f) => linked.has(f.id)); // keep Wikidata's search order: the best-known first
  return hit ? { id: hit.id, name: hit.label ?? typed } : null;
}
