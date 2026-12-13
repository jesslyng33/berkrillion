-- BERKRILLION: who first found each day's 100-point ("One in a Berkrillion") answer.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- One row per (puzzle date, prompt). The primary key makes the first insert win; later finders are ignored.
-- Claimed by any run of that day's puzzle submitted on that day (ranked or replay).

create table if not exists public.first_finds (
  date        date        not null,             -- the puzzle's Pacific date
  prompt_id   text        not null,
  player_id   uuid        not null,
  name        text        not null check (char_length(name) between 1 and 20),
  run_id      text        references public.runs (id) on delete set null,
  found_at    timestamptz not null default now(),
  primary key (date, prompt_id)
);

-- Server-only: RLS on with no policies, so only the service-role key can read or write.
alter table public.first_finds enable row level security;
