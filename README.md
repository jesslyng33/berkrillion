# BERKRILLION

# I love getting freaky with Eric's meat - Aaryan

A daily and ranked inverse-trivia game about Berkeley and UC Berkeley. Seven prompts, 25 seconds each:
any valid answer scores, but the more obscure it is, the more points (and feet of elevation) you earn.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No API keys are needed.

## Modes

- **Daily Climb**: the same 7 prompts for everyone, reseeded at midnight Pacific. Your first run is ranked.
- **Ranked Gauntlet**: 5 prompts against a simulated ghost rival; Elo-style LP gain or loss.
- **Archive & Practice Packs**: replay any past date, or drill one of four themed packs (unranked).
- **Bear Trap**: 2–8 players on one keyboard, a shrinking fuse, three lives each.

## Optional LLM arbiter

Answers are validated against the local dataset (`src/data/berkeleyPrompts.ts`). To also accept real
answers that are not in it yet, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` or
`OPENAI_API_KEY`. Without a key the game is fully local.

## Notes

- Progress is stored in `localStorage` under `berkrillion-storage-v1`.
- The leaderboard and the "what the crowd guessed" bars are simulated on-device; there is no server.
- The dataset was written from general knowledge, not field-checked. Corrections are one-line edits:
  `e("Name", points, "insider note", "alias", ...)`.
