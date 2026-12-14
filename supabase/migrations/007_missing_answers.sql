-- Answers players say are missing from a prompt's list ("Missing an answer?" on the results card).
-- One row per (prompt, normalized answer); times_reported counts every report, so the most-reported ones are the
-- first to add. Only the answer text is kept: no names, IP addresses or browser ids.
create table if not exists public.missing_answers (
  prompt_id        text not null,
  answer_key       text not null,                 -- normalized ("The Cheese Board!" -> "cheese board"), for counting
  answer           text not null check (char_length(answer) between 1 and 80),  -- as the first player typed it
  times_reported   integer not null default 1,
  first_reported   timestamptz not null default now(),
  last_reported    timestamptz not null default now(),
  primary key (prompt_id, answer_key)
);

create index if not exists missing_answers_by_count on public.missing_answers (prompt_id, times_reported desc);

-- No policies: only the server (service-role key) can read or write.
alter table public.missing_answers enable row level security;

-- Adds a report, or counts one more for an answer already reported. Returns the new count.
-- One statement, so two players reporting at the same moment both count.
create or replace function public.report_missing_answer(p_prompt_id text, p_answer_key text, p_answer text)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.missing_answers as m (prompt_id, answer_key, answer)
  values (p_prompt_id, p_answer_key, p_answer)
  on conflict (prompt_id, answer_key)
  do update set times_reported = m.times_reported + 1, last_reported = now()
  returning m.times_reported;
$$;

revoke all on function public.report_missing_answer(text, text, text) from public, anon, authenticated;
