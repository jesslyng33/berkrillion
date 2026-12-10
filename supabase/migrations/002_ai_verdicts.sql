-- BERKRILLION: saved AI rulings for answers that aren't in the answer bank.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- Each (prompt, answer) is judged by Claude once; after that every player gets the same ruling,
-- and the leaderboard re-scores accepted answers from this table.
-- To overrule a ruling, edit its row (valid / pts). To promote a good one into the answer bank,
-- add it to src/data/answers/<category>.json; the bank always wins over this table.

create table if not exists public.ai_verdicts (
  prompt_id    text        not null,
  answer_key   text        not null,             -- normalized answer, e.g. "tp tea"
  typed        text        not null,             -- what the first player actually typed
  valid        boolean     not null,
  name         text        not null,             -- proper name when valid
  pts          integer     not null check (pts in (0, 10, 15, 30, 60, 85, 100)),
  note         text        not null default '',  -- Claude's one-line reason
  model        text        not null,
  times_seen   integer     not null default 1,   -- how many guesses hit this ruling: popular answers belong in the bank
  created_at   timestamptz not null default now(),
  primary key (prompt_id, answer_key)
);

-- Review list: accepted answers people keep giving, per prompt.
create index if not exists ai_verdicts_review_idx on public.ai_verdicts (prompt_id, valid, times_seen desc);

-- Same lockdown as daily_scores: only the server (service-role key) can read or write.
alter table public.ai_verdicts enable row level security;

-- Counts a repeat guess without a read-then-write race.
create or replace function public.bump_ai_verdict(p_prompt_id text, p_answer_key text)
returns void language sql security definer set search_path = public as $$
  update public.ai_verdicts set times_seen = times_seen + 1
  where prompt_id = p_prompt_id and answer_key = p_answer_key;
$$;
revoke all on function public.bump_ai_verdict(text, text) from public, anon, authenticated;
