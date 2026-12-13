-- Player feedback from the FEEDBACK button on the home screen.
-- Only the message, the name the player chose (if any) and the time are kept: no IP addresses or browser ids.
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  message     text not null check (char_length(message) between 1 and 2000),
  player_name text,
  created_at  timestamptz not null default now()
);

-- No policies: only the server (service-role key) can read or write.
alter table public.feedback enable row level security;
