-- BERKRILLION: every finished climb (ranked daily and replays), for share links and answer data.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- daily_scores stays the leaderboard (first ranked climb per player per day).
-- runs keeps everything: each row is one finished game, and its id is the share link (/s/<id>).

create table if not exists public.runs (
  id          text        primary key check (id ~ '^[a-z0-9]{8}$'),  -- short share id
  date        date        not null,             -- the puzzle's Pacific date
  player_id   uuid        not null,             -- random id saved in the player's browser
  name        text        not null check (char_length(name) between 1 and 20),
  mode        text        not null check (mode in ('daily', 'archive')),
  score       integer     not null check (score between 0 and 700),
  feet        integer     not null check (feet between 0 and 307),
  tiers       smallint[]  not null,             -- points per round, in order (for the share card squares)
  answers     jsonb       not null,             -- what they typed each round and what it matched
  created_at  timestamptz not null default now()
);

create index if not exists runs_date_score_idx on public.runs (date, score);
create index if not exists runs_player_idx on public.runs (player_id, created_at desc);

-- Server-only, like daily_scores: RLS on with no policies, so only the service-role key can read or write.
alter table public.runs enable row level security;
