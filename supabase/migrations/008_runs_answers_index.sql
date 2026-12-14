-- BERKRILLION: makes the "N other players answered the same thing" count fast as runs grow.
-- Run once in the Supabase SQL editor (safe to re-run).

-- Index so the database can find runs by answer directly instead of reading every run for the day.
create index if not exists runs_answers_gin_idx on public.runs using gin (answers jsonb_path_ops);

-- How many OTHER players gave this answer to this prompt on this day. Counted in the database so only one number
-- comes back per guess, not every matching run.
create or replace function public.same_answer_count(p_date date, p_prompt text, p_name text, p_player uuid)
returns integer
language sql
stable
as $$
  select count(distinct player_id)::int
  from public.runs
  where date = p_date
    and answers @> jsonb_build_array(jsonb_build_object('promptId', p_prompt, 'matched', p_name))
    and player_id is distinct from p_player;
$$;

-- Server-only, like the runs table: browsers can't call it, only the server's service-role key.
revoke execute on function public.same_answer_count(date, text, text, uuid) from public, anon, authenticated;
grant execute on function public.same_answer_count(date, text, text, uuid) to service_role;
