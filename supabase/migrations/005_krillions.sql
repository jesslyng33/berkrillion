-- BERKRILLION: hide likely cheats from the public leaderboard.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- A climb with 3+ "One in a Krillion" (100-point) answers still counts as a play, but /api/scores leaves it off
-- the board and out of everyone else's rank. Mirrors src/lib/leaderboard/fairPlay.ts.
-- A generated column: Postgres fills it for existing rows now and for every new row, so nothing else writes it.

alter table public.daily_scores
  add column if not exists krillions smallint
  generated always as (jsonb_array_length(jsonb_path_query_array(answers, '$[*] ? (@.pts == 100)'))) stored;

-- The board query: one date, shown climbs only, highest score first.
create index if not exists daily_scores_board_idx
  on public.daily_scores (date, score desc, created_at)
  where krillions < 3;
