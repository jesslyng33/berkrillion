# BERKRILLION

A daily and ranked inverse-trivia game about Berkeley and UC Berkeley. Seven prompts, 25 seconds each:
any valid answer scores, but the more obscure it is, the more points (and feet of elevation) you earn.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No API keys are needed.

## Modes

- **Daily Climb**: the same 7 prompts for everyone, one from each category (Day 1 in a fixed order, then a new order each day); flips at midnight Pacific. Your first run is ranked.
- **Archive**: replay any past date (unranked).

## Answers

Answers are judged on the server, against the answer bank: an exact name or alias counts, a typo gets a
"Did you mean?", anything else is a miss (place and people prompts also get a Google Places / Wikidata check).
There is no AI judge.

**The browser never gets an answer list.** It loads only the day's questions (`/api/day/<date>`, no future days)
and sends each guess to `/api/judge`, which loads just that day's prompts from Supabase and keeps them in memory.
Saved climbs are re-scored on the server (`/api/runs`).

## Where the prompts and answers live

The repo is public, so the prompt bank is **not in git**. It lives in Supabase (`supabase/migrations/005_content.sql`)
and you edit it as local JSON files (`src/data/prompts/`, `src/data/answers/`, gitignored):

```bash
npm run content:pull     # first, on a new machine (and before editing, to get others' changes)
# ...edit the files, run npm run aliases and npm test...
npm run content:push     # upload; live on the site within 5 minutes
npm run content:status   # what differs between here and Supabase
npm run content:history -- <prompt id>        # older versions of that prompt's answers (who, when)
npm run content:history -- <prompt id> <#>    # put one back in your local files, then check and push
```

Every change to a prompt or an answer list is kept in `content_history` (`supabase/migrations/006_content_history.sql`),
so a bad push can be undone. A push validates everything first and uploads only what changed. It refuses if someone else pushed since your last
pull (and a pull refuses to overwrite edits you haven't pushed); add `-- --force` to override. Locally, `npm run dev`
reads your local files (unpushed edits included); set `CONTENT_SOURCE=supabase` to play what's in Supabase instead.

## Notes

- Progress is stored in `localStorage` under `berkrillion-storage-v1`.
- Answer corrections are one-line edits in `src/data/answers/**/<category>.json`, then `npm run content:push`.

## Daily prompts

Every daily asks one prompt from each category, always in this order: academic, club, person,
frat/sorority, food, location, Bay Area. Day 1 asks the first prompt of each category, day 2 the second,
and so on, following the order in `src/data/prompts/upcoming.json`. No shuffling. A category that runs
out starts over from its own first prompt. Prompts with no answers yet are skipped until they get some.
Day 1 uses `DAILY_CATEGORY_ORDER`; later days shuffle it by date (`categoryOrderFor` in `src/lib/daily/schedule.ts`).

These files are gitignored (see above: `npm run content:pull` / `content:push`).

| Path | What it holds |
|---|---|
| `src/data/prompts/upcoming.json` | Questions not asked yet, **in asking order**. Reorder or add prompts here. |
| `src/data/prompts/used.json` | Questions already asked, each marked with `usedOn` (the date). |
| `src/data/prompts/days.json` | Exactly which prompts went out on each past day. |
| `src/data/answers/upcoming/<category>.json` | Answers for upcoming questions, keyed by prompt id. Add new answers here. |
| `src/data/answers/used/<category>.json` | Answers for questions already asked. |

```bash
npm run prompts:status    # what goes out on which day, and what's waiting for answers
npm run prompts:archive   # move every day up to today from upcoming/ to used/ — run by hand only once the app is public
```

Archiving never changes what any day shows; it refuses to write if it would. Run it before you
reorder `upcoming.json`, so past days are pinned first.

## Answer aliases

Every answer lists the other ways players type it (`"aliases"` in its JSON line): nicknames (`pike`),
acronyms (`vlsb`), short names (`berkeley consulting`), last names. When you add answers, add the
aliases a rule can't know, then run:

```bash
npm run aliases          # add rule-based aliases (src/lib/aliases.ts) to every answer file
npm run aliases:check    # list what's missing; `npm test` fails while anything is
```

See `CLAUDE.md` for the full rules.

## Layout

```
src/
  app/                 Next.js page and API routes (api/day, api/judge, api/runs)
  components/
    game/              the climb: GameArena, RevealOverlay, ClimbHud, ElevationRail, ResultsReceipt
    home/              HomeScreen, ArchiveModal
    modes/             BearTrapMode
    scene/             CampanileScene
    ui.tsx             shared UI bits
  data/                schema.ts, bank.ts (validation), prompts/ + answers/ (gitignored: npm run content:pull)
  lib/
    daily/             calendar.ts (Pacific dates), schedule.ts (which prompts each day)
    game/              resolver, judge, suggest, ranked (+ tests)
    leaderboard/       client.ts (browser) and server.ts (Supabase)
    aliases.ts         alias rules
    random.ts, sound.ts
  store/               zustand game store
scripts/               content.ts (pull/push), prompts.ts (status/archive), aliases.ts, build-sources.mjs, lib/ (data file I/O)
research/
  answers/             research notes per round (round1, round2, round3)
  sources/             where answers come from + link checks (`npm run sources`)
supabase/migrations/   leaderboard schema
```
