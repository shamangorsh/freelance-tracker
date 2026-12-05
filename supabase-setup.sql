-- Freelance Tracker: database setup for sync.
-- Paste all of this into Supabase → SQL Editor → New query, then click "Run".

create table if not exists public.projects (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         text    not null,
  data       jsonb   not null default '{}'::jsonb,
  updated_at bigint  not null,          -- time of the last change (milliseconds)
  deleted    boolean not null default false,
  primary key (user_id, id)
);

-- Security: every user can see and change ONLY their own projects.
alter table public.projects enable row level security;

drop policy if exists "Read own projects"   on public.projects;
drop policy if exists "Insert own projects" on public.projects;
drop policy if exists "Update own projects" on public.projects;
drop policy if exists "Delete own projects" on public.projects;

create policy "Read own projects"   on public.projects for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Insert own projects" on public.projects for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own projects" on public.projects for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own projects" on public.projects for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.projects to authenticated;
revoke all on public.projects from anon;
