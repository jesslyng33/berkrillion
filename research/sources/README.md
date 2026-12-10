# Data sources

Where every answer in `src/data/answers/{upcoming,used}/` comes from, by category.

| File | What it is |
|---|---|
| `structured.json` | **Hand-curated.** The main lists, directories and APIs each category's answer pool was built from (e.g. CalGreeks chapter list, bart.gov, the DeCal API, Wikidata, OpenStreetMap). Edit this when you use a new source. |
| `<category>.md` | **Generated.** Readable report: structured sources, per-answer links grouped by site with live/dead counts, and dead links to re-source. |
| `<category>.json` | **Generated.** Every per-answer link (`source` or club `website`) with the prompts and answers it backs and its last check result. |
| `link-status.json` | **Generated.** Last HTTP result per link and the date it was checked. |

Categories: academic, clubs, people, greek, food, location, bayarea.

## Rebuild

```sh
npm run sources         # rebuild reports from saved link statuses
npm run sources:check   # re-check every link first (~1–2 min), then rebuild
```

Run `sources:check` after merging new answers.

## Link statuses

- **live**: the link answered (2xx/3xx).
- **dead**: 404/410 or no response. Usually the page moved; it rarely means the place or club is gone.
  Re-source the answer rather than deleting it.
- **blocked**: the site refuses automated checks (401/403/429/5xx), as Yelp and some club sites do. Check by hand.

Research notes for each round (tier strategies, rejected answers, roster metadata) are in `../answers/`.
