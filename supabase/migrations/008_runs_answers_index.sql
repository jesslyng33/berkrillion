-- BERKRILLION: makes the "N other players answered the same thing" count fast as runs grow.
-- Optional (the count works without it, just slower). Run once in the Supabase SQL editor.
create index if not exists runs_answers_gin_idx on public.runs using gin (answers jsonb_path_ops);
