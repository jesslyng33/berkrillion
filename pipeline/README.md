# Data pipeline

Builds and refreshes BerKrillion's answer pools from saved, declarative specs. It is repeatable, cached, and needs
no LLM for the bulk of the work.

## Why it works this way

The first answer pools came from research agents. That approach is costly (about 700 tokens per answer), every
run gives different results, and it is throttled by search and API limits. Krillion's own model fixes all three. As
one site's summary of its FAQ puts it, rarity comes from how often a name turns up in what people read and write,
with an LLM and a manual pass only as a fallback. This pipeline does the same for Berkeley:

1. **Candidates** come from structured sources that list a whole category at once: OpenStreetMap for every café in
   Berkeley, Wikidata for every Cal football player, and official APIs such as BART's station list.
2. **Signals** measure how well-known each candidate is:
   - `mentions`: how many documents in a **Berkeley text corpus** (Daily Cal, Berkeleyside, r/berkeley) mention it.
     This is the student-salience signal.
   - `pageviews`: English Wikipedia views (median day × 365, batched 50 titles per call).
   - `ridership`: BART's monthly exits per station.
   - `osm`: how richly OpenStreetMap describes a place, and how many locations it has.
3. **Tiers** are cut from a weighted mix of those signals (`tier.ts`):
   - The top `corePool` candidates are spread across the owner's distribution (Plankton 20% / Schooler 35% /
     Rare 30% / Deep Cut 15%), and everything below the core is Deep Cut.
   - Plankton needs two signals that agree.
   - Too Clever and One in a Krillion are never assigned automatically; those are human picks.
4. **Merging** (`merge.ts`) never touches `locked` answers or curated tiers, keeps existing notes and links, keeps
   answers the sources don't know about, and gives the same result when rerun.
   - **New answers** are always tiered from the signals.
   - **Existing answers keep their tier** unless the spec sets `"retier": true`. Use that only with a strong, direct
     signal, such as BART ridership or pageviews for famous people.
   - **Why:** in testing, corpus mentions were too noisy to beat curated tiers for clubs, Greek chapters, classes,
     professors and restaurants. Common-word names ("Delta", "Core") and short forms ("61A", "Hug") get miscounted.

## Commands

```sh
npm run data:corpus                       # build/extend the Berkeley corpus (incremental; first run is slow)
npm run data:corpus -- --only reddit      # one corpus source: dailycal | berkeleyside | reddit
npm run data:build -- --dry               # run every spec, write reports only
npm run data:build                        # run every spec and update src/data/answers/**
npm run data:build -- --prompt food-berkeley-coffee-shop
npm run data:build -- --category people
npx vitest run pipeline                   # pipeline tests
```

Each run writes `pipeline/reports/<prompt-id>.md`. A report lists the sources and weights; what was added,
re-tiered and kept; each answer's signals; and the answers no source confirmed, which need a manual check.
Read it before committing.

Every HTTP response is cached under `pipeline/.cache/` (gitignored), so a rerun makes no network calls until the
cache expires (14–60 days, depending on the source). The corpus is stored there too, as normalized text only.
It never stores usernames.

## Adding a prompt

Add `pipeline/specs/<category>/<prompt-id>.json`:

```json
{
  "prompt": "food-berkeley-coffee-shop",
  "category": "food",
  "description": "What this pool is and where it comes from (shown in the report).",
  "sources": [{ "type": "overpass", "areaRelation": 2833528, "selectors": ["[\"shop\"=\"coffee\"]"] }],
  "signals": { "mentions": 0.6, "osm": 0.25, "pageviews": 0.15 },
  "corePool": 40,
  "exclude": ["Names the source returns that don't fit the prompt"]
}
```

Source types:

| type | Use for | Notes |
|---|---|---|
| `overpass` | places (food, stores, gyms, parks, beaches, venues) | `areaRelation` is an OSM relation id: Berkeley `2833528`. Each `selectors` entry is an Overpass filter. |
| `overture` | places OSM misses (small shops, new openings) | [Overture Maps](https://overturemaps.org) places, read with DuckDB straight from the public release files (no key). Give `bbox` `[west, south, east, north]` (Berkeley `[-122.33, 37.84, -122.23, 37.91]`), `locality` (`"Berkeley"`), and `categories` from Overture's taxonomy (`bubble_tea_shop`, `coffee_shop`, `restaurant`, `grocery_store`, …; a parent like `restaurant` takes every kind). Optional `excludeCategories`, `minConfidence` (default 0.6), `release` (default latest). Skips closed places, merges chains, trims "- Berkeley" and non-Latin text from names. Put it after `overpass` so OSM's attributes win. Data license CDLA-Permissive-2.0: credit "Overture Maps Foundation". |
| `wikidata` | people, companies, teams, colleges, labs | SPARQL that selects `?item ?itemLabel`, optionally `?article ?alias`. Cal football = `wdt:P54 wd:Q3650742`. Educated at UC Berkeley = `wdt:P69 wd:Q168756`. |
| `bart-stations` | BART stops | Official station API. Pair it with the `ridership` signal. |
| `firecrawl` | JavaScript-heavy pages (club team pages, deal pages) | Needs `FIRECRAWL_API_KEY` (skipped without it). `itemPattern` is a regex whose first group is one name. Rosters: names and roles from the club's own public page only. |

To pin one answer's tier from the spec, give its `list` item a `"tier"` (e.g. `{ "name": "Gourmet Ghetto", "tier": "Rare" }`).
That overrides signals and curated tiers. To protect a hand-curated answer from the pipeline entirely, add
`"locked": true` to it in the answers file.

## Where LLMs and agents still help

- **Writing specs:** one small JSON file per prompt, written once.
- **Aliases and curated tiers:** proposing aliases, and Too Clever and One in a Krillion picks, for a prompt's top
  answers. Done as one cheap batched call per prompt; never applied automatically.
- **No structured source:** prompts like slang, food deals, creators and "person in X". Use `firecrawl` specs where a
  page lists them; otherwise the owner supplies the answers and they are `locked`.

## Later

The best rarity signal is the game itself. Log every guess, including misses, re-tier from how often players
actually give each answer (the *Pointless* model), and queue frequent misses as candidate answers.

## Added for people and club directories

- **`sitemap` source** (`sources/sitemap.ts`): every page of a site's sitemap that matches `urlPattern`, one candidate
  per page, fetched plainly and cached (no Firecrawl credits). Used for the berkeleygoggles.org club directory: the
  name comes from the page title, acronym tags become aliases, and the directory's categories (`filterPattern`) feed
  the category club prompts through `include` (e.g. `["Consulting", "Entrepreneurship"]`).
- **`sitelinks` signal** (`signals/wikifame.ts`): how many language Wikipedias cover the entity. It's tied to the
  Wikidata id, so two people with the same name can't borrow each other's fame.
- **`relevance`**: Berkeley/Cal article titles that a hand-listed person's Wikipedia article must link to. Otherwise
  their article is dropped (this catches the wrong "George Dixon"). Wikidata-query results already prove the link.
- **`mentionContext`**: only corpus documents containing one of these words count for `mentions`. For example, a
  basketball player's name only counts in basketball stories.
- **`demoteUnseen`** (with `retier`): answers with no evidence become Deep Cut. Existing answers that no source returns
  are scored from their own Wikipedia link (or a checked guess from their name) first.
- **Top-tier review pins**: for fame prompts (famous alum, founders, creators), the obvious picks are pinned by hand in
  a `pins: true` list marked `"note": "top-tier review"`. A pin also applies to an existing answer that no source finds.
