-- Product layer, item 3: in app feedback (2026-12-02).
--
-- public.feedback is the fleet's feedback inbox on the shared
-- project. Write only from the apps: a signed in user can insert
-- rows carrying their own user id, and there is deliberately no
-- select, update, or delete policy for any API role, so nobody
-- can read another traveler's feedback (or their own) through the
-- API. Reading happens outside the API, by the maker, with the
-- service role. Additive only: one new table, nothing existing
-- changes.

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null check (topic in ('Bug', 'Idea', 'Question', 'Praise', 'Other')),
  message text not null check (char_length(message) between 1 and 4000),
  diagnostics text check (diagnostics is null or char_length(diagnostics) <= 20000),
  app_version text not null default '',
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

drop policy if exists feedback_insert_own on public.feedback;
create policy feedback_insert_own on public.feedback
  for insert to authenticated
  with check (auth.uid() = user_id);

revoke all on public.feedback from anon, authenticated;
grant insert on public.feedback to authenticated;
