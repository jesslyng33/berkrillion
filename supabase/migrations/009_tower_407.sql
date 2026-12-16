-- BERKRILLION: the climb is now 407 ft (was 307). Let saved feet go up to 407,
-- or every climb past 307 ft would fail to save. Run once in the Supabase SQL editor BEFORE deploying.
alter table public.daily_scores drop constraint if exists daily_scores_feet_check;
alter table public.daily_scores add constraint daily_scores_feet_check check (feet between 0 and 407);
alter table public.runs drop constraint if exists runs_feet_check;
alter table public.runs add constraint runs_feet_check check (feet between 0 and 407);
