-- BERKRILLION daily leaderboard.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- One row per player per Pacific date. "Resetting" the board is just reading a new date:
-- old days stay here, so past leaderboards and guess data are kept.

create table if not exists public.daily_scores (
  id          bigint generated always as identity primary key,
  date        date        not null,             -- Pacific calendar date of the puzzle, set by the server
  player_id   uuid        not null,             -- random id saved in the player's browser (no accounts yet)
  name        text        not null check (char_length(name) between 1 and 20),
  score       integer     not null check (score between 0 and 700),
  feet        integer     not null check (feet between 0 and 307),
  answers     jsonb       not null,             -- what they typed each round, for tuning rarity later
  created_at  timestamptz not null default now(),
  unique (date, player_id)                      -- only a player's first climb of the day counts
);

-- The leaderboard query: one date, highest score first.
create index if not exists daily_scores_date_score_idx
  on public.daily_scores (date, score desc, created_at);

-- Lock the table down. With RLS on and no policies, the public (anon) key can't read or write it;
-- only the server, using the secret service-role key in /api/scores, can.
alter table public.daily_scores enable row level security;
