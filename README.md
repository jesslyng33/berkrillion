# BERKRILLION

A daily and ranked inverse-trivia game about Berkeley and UC Berkeley. Seven prompts, 25 seconds each:
any valid answer scores, but the more obscure it is, the more points (and feet of elevation) you earn.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No API keys are needed.

## Modes

- **Daily Climb**: the same 7 prompts for everyone, taken in fixed order from the prompt queue; flips at midnight Pacific. Your first run is ranked.
- **Archive**: replay any past date (unranked).
- **Bear Trap**: 2–8 players on one keyboard, a shrinking fuse, three lives each.

## Optional LLM arbiter

Answers are validated against the local dataset (`src/data/`). To also accept real
answers that are not in it yet, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` or
`OPENAI_API_KEY`. Without a key the game is fully local.

## Notes

- Progress is stored in `localStorage` under `berkrillion-storage-v1`.
- The leaderboard and the "what the crowd guessed" bars are simulated on-device; there is no server.
- Answer corrections are one-line edits in `src/data/answers/**/<category>.json`.

## Daily prompts

The daily asks prompts in the exact order of `src/data/prompts/upcoming.json`, 7 a day, with no shuffling.
Prompts with no answers yet are skipped until they get some.

| Path | What it holds |
|---|---|
| `src/data/prompts/upcoming.json` | Questions not asked yet, **in asking order**. Reorder or add prompts here. |
| `src/data/prompts/used.json` | Questions already asked, each marked with `usedOn` (the date). |
| `src/data/prompts/days.json` | Exactly which prompts went out on each past day. |
| `src/data/answers/upcoming/<category>.json` | Answers for upcoming questions, keyed by prompt id. Add new answers here. |
| `src/data/answers/used/<category>.json` | Answers for questions already asked. |

```bash
npm run prompts:status    # what goes out on which day, and what's waiting for answers
npm run prompts:archive   # move every day up to today from upcoming/ to used/ (also runs before `npm run dev`)
```

Archiving never changes what any day shows; it refuses to write if it would. Run it before you
reorder `upcoming.json`, so past days are pinned first.

## Layout

```
src/
  app/                 Next.js page and API routes (api/scores, api/validate)
  components/
    game/              the climb: GameArena, RevealOverlay, ClimbHud, ElevationRail, ResultsReceipt
    home/              HomeScreen, ArchiveModal
    modes/             BearTrapMode
    scene/             CampanileScene
    ui.tsx             shared UI bits
  data/                schema.ts, bank.ts (loader + validation), prompts/, answers/
  lib/
    daily/             calendar.ts (Pacific dates), schedule.ts (which prompts each day)
    game/              resolver, judge, suggest, ranked (+ tests)
    leaderboard/       client.ts (browser) and server.ts (Supabase)
    random.ts, sound.ts
  store/               zustand game store
scripts/               prompts.ts (status/archive), build-sources.mjs
research/
  answers/             research notes per round (round1, round2, round3)
  sources/             where answers come from + link checks (`npm run sources`)
supabase/migrations/   leaderboard schema
```
