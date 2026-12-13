-- BERKRILLION: the prompt bank (questions and answers), kept out of the public repo.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- Edited locally as JSON files (src/data/prompts, src/data/answers; gitignored) and synced with
-- `npm run content:push` / `npm run content:pull` (scripts/content.ts). The server reads only the day being played:
-- the questions (content_prompts, no answers) to plan the day, then just that day's rows from content_answers.
-- Each row keeps the item exactly as written (raw / answers) and its place in its file (position).

create table if not exists public.content_prompts (
  id            text        primary key,
  bucket        text        not null check (bucket in ('upcoming', 'used')),
  position      integer     not null check (position >= 0),   -- order in prompts/<bucket>.json (the daily's order)
  category      text        not null,
  answer_count  integer     not null check (answer_count >= 0), -- 0: the daily skips it
  raw           jsonb       not null,                          -- the question as written
  hash          text        not null,
  updated_at    timestamptz not null default now()
);

create table if not exists public.content_answers (
  prompt_id   text        primary key references public.content_prompts (id) on delete cascade,
  bucket      text        not null check (bucket in ('upcoming', 'used')),
  category    text        not null,
  position    integer     not null check (position >= 0),     -- order in answers/<bucket>/<category>.json
  answers     jsonb       not null,                          -- the answer list as written
  hash        text        not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.content_days (
  date        date        primary key,
  position    integer     not null check (position >= 0),
  raw         jsonb       not null,                          -- { date, ids } as in prompts/days.json
  hash        text        not null,
  updated_at  timestamptz not null default now()
);

-- One row: the hash of the whole bank at the last push, so a push can tell someone else pushed since.
create table if not exists public.content_meta (
  key         text        primary key,
  value       text        not null,
  updated_at  timestamptz not null default now()
);

create index if not exists content_prompts_bucket_position_idx on public.content_prompts (bucket, position);

-- Server-only, like daily_scores and runs: RLS on with no policies, so only the service-role key can read or write.
-- (The browser never talks to Supabase directly; the anon key can't read a single answer.)
alter table public.content_prompts enable row level security;
alter table public.content_answers enable row level security;
alter table public.content_days    enable row level security;
alter table public.content_meta    enable row level security;
