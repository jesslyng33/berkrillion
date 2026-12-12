-- Live Google Places check: one row per (prompt, normalized guess) that was looked up.
-- Saves Google calls (each new guess is checked once) and lets the leaderboard count answers Google confirmed.
-- Google's terms allow storing only the place id: no names, addresses or ratings from Google are kept here.
create table if not exists public.place_verdicts (
  prompt_id   text not null,
  answer_key  text not null,                 -- the guess, normalized ("the cheese board" -> "cheese board")
  valid       boolean not null,              -- a real place of the right kind in Berkeley
  place_id    text,                          -- Google place id, when valid
  entity_name text,                          -- our own answer name, when Google's place is already on the list
  times_seen  integer not null default 1,    -- how often players have typed it: frequent ones belong on the list
  checked_at  timestamptz not null default now(),
  primary key (prompt_id, answer_key)
);

-- No policies: only the server (service-role key) can read or write.
alter table public.place_verdicts enable row level security;
