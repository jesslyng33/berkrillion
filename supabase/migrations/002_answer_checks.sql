-- Live answer checks: one row per (prompt, normalized guess) that a live source was asked about,
-- for guesses the answer list doesn't have (Google Places for place prompts; more sources can share it).
-- Saves calls (each new guess is checked once) and lets the leaderboard count answers a live source confirmed.
-- Google's terms allow storing only the place id: no names, addresses or ratings from Google are kept here.
create table if not exists public.answer_checks (
  prompt_id   text not null,
  answer_key  text not null,                 -- the guess, normalized ("the cheese board" -> "cheese board")
  source      text not null,                 -- which live check answered: 'google_places', ...
  valid       boolean not null,              -- real, and the right kind of answer for the prompt
  external_id text,                          -- the source's id for it, when valid (a Google place id, ...)
  entity_name text,                          -- our own answer name, when it's already on the list
  times_seen  integer not null default 1,    -- how often players have typed it: frequent ones belong on the list
  checked_at  timestamptz not null default now(),
  primary key (prompt_id, answer_key)
);

-- No policies: only the server (service-role key) can read or write.
alter table public.answer_checks enable row level security;
