-- BERKRILLION: history for the prompt bank, so an answer list (or a prompt) can be seen and restored as it was
-- before a push. The bank isn't in git anymore, so this is its undo button.
-- Run once in the Supabase dashboard after 005_content.sql: SQL Editor → New query → paste → Run.
--
-- A trigger copies the old row into content_history whenever a prompt or an answer list is changed or deleted,
-- however it happens: `npm run content:push` (with or without --force) or an edit in the table editor.
-- `npm run content:history -- <prompt id>` lists the saved versions; `-- <prompt id> <version id>` puts one back in
-- the local files, ready to check and push.

-- Who last changed each row (`npm run content:push` fills it from `git config user.name`).
alter table public.content_prompts add column if not exists updated_by text;
alter table public.content_answers add column if not exists updated_by text;

create table if not exists public.content_history (
  id          bigint      generated always as identity primary key,
  table_name  text        not null check (table_name in ('content_prompts', 'content_answers')),
  prompt_id   text        not null,
  action      text        not null check (action in ('update', 'delete')),
  old_row     jsonb       not null,                 -- the whole row before the change (its answers / raw included)
  changed_by  text,                                 -- who made the change, when known
  changed_at  timestamptz not null default now()
);

create index if not exists content_history_prompt_idx on public.content_history (prompt_id, changed_at desc);

create or replace function public.content_keep_history() returns trigger
language plpgsql
set search_path = public
as $$
declare
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb;                                    -- only on an update (a delete has no new row)
begin
  if TG_OP = 'UPDATE' then
    new_row := to_jsonb(NEW);
  end if;
  -- A push also re-sends rows whose content didn't change: one moved in its file (adding a prompt shifts the ones
  -- after it), or a prompt archived from upcoming to used. Only a real change to the answers or the question is kept.
  if TG_OP = 'UPDATE'
     and (old_row -> 'answers') is not distinct from (new_row -> 'answers')
     and (old_row -> 'raw') is not distinct from (new_row -> 'raw') then
    return NEW;
  end if;
  insert into public.content_history (table_name, prompt_id, action, old_row, changed_by)
  values (
    TG_TABLE_NAME,
    coalesce(old_row ->> 'prompt_id', old_row ->> 'id'),
    lower(TG_OP),
    old_row,
    new_row ->> 'updated_by'
  );
  -- A BEFORE trigger must hand back the row, or the change is cancelled: OLD lets a delete go ahead.
  if TG_OP = 'DELETE' then
    return OLD;
  end if;
  return NEW;
end;
$$;

drop trigger if exists content_prompts_history on public.content_prompts;
create trigger content_prompts_history
  before update or delete on public.content_prompts
  for each row execute function public.content_keep_history();

drop trigger if exists content_answers_history on public.content_answers;
create trigger content_answers_history
  before update or delete on public.content_answers
  for each row execute function public.content_keep_history();

-- Server-only, like the other content tables.
alter table public.content_history enable row level security;
