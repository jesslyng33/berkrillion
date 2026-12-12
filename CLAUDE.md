# BERKRILLION

Daily Berkeley trivia game (Next.js). The README has the layout, the modes and the daily prompt workflow.

## Answers never go in git or the browser

The repo is **public**. The prompt and answer files (`src/data/prompts/`, `src/data/answers/`) are gitignored and
live in Supabase. Edit them locally:

1. `npm run content:pull` before editing (a fresh checkout has no files until you do).
2. Edit, then `npm run aliases` and `npm test`.
3. `npm run content:push`. It's live on the site within 5 minutes. Never `git add` these folders.

The browser only ever gets a day's questions (`/api/day/<date>`, never a future day); every guess is judged by
`/api/judge` on the server. So **never import `@/data/bank`, `src/lib/content/server.ts` or `localFiles.ts` from a
`"use client"` file**, and never send a prompt's `entities` in an API response. `research/` notes with answer names
must not be committed either.

## Adding or editing answers: always add aliases

Answers live in `src/data/answers/upcoming/<category>.json`, keyed by prompt id, one answer per line:

```json
{"name":"Phi Kappa Sigma","tier":"Schooler","source":"https://…","aliases":["phi kap","skulls"]}
```

Every answer must carry the other ways a player would really type it. A player who types the name they
actually use and gets "isn't on the list" is a bug. So whenever you add or change answers:

1. **Write hand-picked aliases** in `aliases` (lowercase) for anything a rule can't know:
   - nicknames and slang: Pi Kappa Alpha → `pike`, Marshawn Lynch → `beast mode`, Sather Tower → `campanile`
   - acronyms actually in use: Valley Life Sciences Building → `vlsb`, Golden Gate Park → `ggp`
   - common short names: Machine Learning at Berkeley → `ml@b`, Trader Joe's → `tjs`
2. **Run `npm run aliases`**. It adds the rule-based ones (`src/lib/aliases.ts`): Greek-letter initials
   (Phi Kappa Sigma → `pks`), names without "Club/Society/at Berkeley" (Berkeley Consulting Club →
   `berkeley consulting`), bracketed acronyms, slash names, St/Ave/Mt swaps, and people's last name and
   first + last name.
3. **Run `npm test`.** `src/lib/aliases.test.ts` fails while any rule-based alias is missing.

Don't write aliases the matcher already handles (`src/lib/game/resolver.ts`): case, accents, punctuation,
spacing, hyphens, a leading "the/uc/cal/berkeley", or one generic trailing word like "hall" or "library".
Never add an alias that also fits a different answer to the same prompt. `npm run aliases` drops those and
any already-reachable ones.

For many hand-picked aliases at once, put them in a file `{ "<prompt id>": { "<answer name>": ["alias"] } }`
and run `npm run aliases -- --add <file>`. They go through the same checks.

## Prompts

- The daily asks one prompt per category, taking each category's prompts in the written order of
  `src/data/prompts/upcoming.json` (never reorder that file). Days before `SHUFFLE_FROM` (2026-12-14) ask the
  categories in `DAILY_CATEGORY_ORDER`; from then on each day shuffles the category order with its date as the seed
  (`categoryOrderFor` in `src/lib/daily/schedule.ts`), so all players see the same order on a given day. Never change
  the order of a day that has already gone out.
- A prompt with `"slot":"<category>"` is asked in that category's place in the day while keeping its own category
  (a people prompt can fill the food slot). Its answers stay in its own category's file.
- **The app is not public yet: archive nothing.** Asked prompts and their answers move to `prompts/used.json` and
  `answers/used/` only when the owner says the app is live, by running `npm run prompts:archive` by hand. It no
  longer runs before `npm run dev`; don't add it back. Only add new answers to `answers/upcoming/`. Never re-add
  answers for a prompt that is in `prompts/used.json` to `upcoming/`.
- `npm run prompts:status` shows what goes out on which day.
- **Every food, location, Bay Area and people prompt needs a `"live"` setting** on its line in `upcoming.json`
  (`npm test` fails without one). It's the check for a guess the answer list doesn't have:
  `{"source":"google_places","types":[...],"area":"berkeley|downtown_berkeley|oakland|sf|bay_area"}` (Google place types, `*` wildcard),
  `{"source":"wikidata","where":"<SPARQL on ?item>"}` (shorthands like `$alum`, `$town` in `src/lib/game/wikidataQuery.ts`),
  or `false` when nothing can check it (slang, BART lines). Add `"pts":60` for broad prompts (SF, Oakland, Bay Area);
  the default is 85.

## Checks

`npm run typecheck`, `npm test`, `npm run aliases:check`.
