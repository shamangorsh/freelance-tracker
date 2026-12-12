-- Freelance Tracker: database setup for shared projects (added in version 33).
-- Run supabase-setup.sql first. Then paste all of this into Supabase → SQL Editor → New query, and click "Run".
-- It is safe to run it again.
--
-- Two or more people work on one project. Only the fields listed in shares.js go here:
-- name, client, status, deadline, notes, picture and tasks. The price, advances and payment
-- are NOT here: they stay in the private "projects" table of each person.
--   shares         one row per shared project
--   share_members  who can see it
--   share_invites  secret invite links (each works once, for 7 days)
--   share_items    the content: one row per field ("f:name") and per task ("t:<id>")

create table if not exists public.shares (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  project_id text not null check (length(project_id) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (owner_id, project_id)
);
create table if not exists public.share_members (
  share_id uuid not null references public.shares (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  name     text not null check (length(name) between 1 and 40),
  primary key (share_id, user_id)
);
create index if not exists share_members_user on public.share_members (user_id);
create table if not exists public.share_invites (
  share_id   uuid primary key references public.shares (id) on delete cascade,
  token      text not null unique,
  expires_at timestamptz not null
);
create table if not exists public.share_items (
  share_id   uuid   not null references public.shares (id) on delete cascade,
  key        text   not null check (length(key) between 3 and 100),
  data       jsonb  check (octet_length(data::text) <= 100000), -- null = deleted
  updated_at bigint not null,                                   -- time of the change (milliseconds)
  updated_by uuid,
  prev_at    bigint,                                            -- the version the writer had seen (null = none)
  primary key (share_id, key)
);

-- ---------- helper functions (in a schema that the API cannot reach) ----------

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.is_share_member(p_share text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.share_members m
                 where m.user_id = (select auth.uid()) and m.share_id::text = p_share);
$$;

-- The owner can remove other people; everybody except the owner can leave.
create or replace function private.can_remove_member(p_share uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shares s
                 where s.id = p_share and s.owner_id <> p_user
                   and (select auth.uid()) in (p_user, s.owner_id));
$$;

-- A change is accepted only if its writer had seen the latest version (prev_at). Otherwise two people
-- who change the same task at the same moment would overwrite each other. The app then merges and tries again.
create or replace function private.share_item_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.prev_at is distinct from old.updated_at or new.updated_at <= old.updated_at) then
    return null;
  end if;
  new.updated_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists share_item_guard on public.share_items;
create trigger share_item_guard before insert or update on public.share_items
  for each row execute function private.share_item_guard();

revoke all on function private.is_share_member(text), private.can_remove_member(uuid, uuid), private.share_item_guard() from public, anon;
grant execute on function private.is_share_member(text), private.can_remove_member(uuid, uuid) to authenticated;

-- ---------- actions the app can call ----------

-- Start sharing one of my projects (calling it again gives the same share).
create or replace function public.create_share(p_project text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  insert into public.shares (owner_id, project_id) values (me, p_project)
    on conflict (owner_id, project_id) do update set project_id = excluded.project_id
    returning id into s;
  insert into public.share_members (share_id, user_id, name) values (s, me, trim(p_name))
    on conflict (share_id, user_id) do update set name = excluded.name;
  return s;
end $$;

-- Make an invite link (only the owner). A new link replaces the old one.
create or replace function public.create_share_invite(p_share uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare new_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.shares where id = p_share and owner_id = auth.uid()) then
    raise exception 'not_owner';
  end if;
  insert into public.share_invites (share_id, token, expires_at)
    values (p_share, new_token, now() + interval '7 days')
    on conflict (share_id) do update set token = excluded.token, expires_at = excluded.expires_at;
  return new_token;
end $$;

-- Use an invite link. The link stops working after one new person joins.
create or replace function public.join_share(p_token text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select share_id into s from public.share_invites
    where token = p_token and expires_at > now() for update;
  if s is null then raise exception 'invite_invalid'; end if;
  if exists (select 1 from public.share_members where share_id = s and user_id = me) then return s; end if;
  insert into public.share_members (share_id, user_id, name) values (s, me, trim(p_name));
  delete from public.share_invites where share_id = s;
  return s;
end $$;

revoke all on function public.create_share(text, text), public.create_share_invite(uuid), public.join_share(text, text) from public, anon;
grant execute on function public.create_share(text, text), public.create_share_invite(uuid), public.join_share(text, text) to authenticated;

-- ---------- security: only the members of a share can see or change it; nobody can read invites ----------

alter table public.shares        enable row level security;
alter table public.share_members enable row level security;
alter table public.share_invites enable row level security;
alter table public.share_items   enable row level security;

revoke all on public.shares, public.share_members, public.share_invites, public.share_items from anon, authenticated;
grant select, delete on public.shares to authenticated;
grant select, delete on public.share_members to authenticated;
grant select, insert, update on public.share_items to authenticated;

drop policy if exists "Members see the share"    on public.shares;
drop policy if exists "Owner ends the share"     on public.shares;
drop policy if exists "Members see each other"   on public.share_members;
drop policy if exists "Leave or remove a person" on public.share_members;
drop policy if exists "Members read items"       on public.share_items;
drop policy if exists "Members add items"        on public.share_items;
drop policy if exists "Members change items"     on public.share_items;

create policy "Members see the share" on public.shares for select to authenticated
  using (private.is_share_member(id::text));
create policy "Owner ends the share" on public.shares for delete to authenticated
  using (owner_id = (select auth.uid()));
create policy "Members see each other" on public.share_members for select to authenticated
  using (private.is_share_member(share_id::text));
create policy "Leave or remove a person" on public.share_members for delete to authenticated
  using (private.can_remove_member(share_id, user_id));
create policy "Members read items" on public.share_items for select to authenticated
  using (private.is_share_member(share_id::text));
create policy "Members add items" on public.share_items for insert to authenticated
  with check (private.is_share_member(share_id::text));
create policy "Members change items" on public.share_items for update to authenticated
  using (private.is_share_member(share_id::text)) with check (private.is_share_member(share_id::text));

-- ---------- pictures of shared projects: pictures/shared/<share id>/<time of change> ----------

drop policy if exists "Read shared pictures"   on storage.objects;
drop policy if exists "Add shared pictures"    on storage.objects;
drop policy if exists "Change shared pictures" on storage.objects;
drop policy if exists "Delete shared pictures" on storage.objects;

create policy "Read shared pictures" on storage.objects for select to authenticated
  using (bucket_id = 'pictures' and (storage.foldername(name))[1] = 'shared' and private.is_share_member((storage.foldername(name))[2]));
create policy "Add shared pictures" on storage.objects for insert to authenticated
  with check (bucket_id = 'pictures' and (storage.foldername(name))[1] = 'shared' and private.is_share_member((storage.foldername(name))[2]));
create policy "Change shared pictures" on storage.objects for update to authenticated
  using (bucket_id = 'pictures' and (storage.foldername(name))[1] = 'shared' and private.is_share_member((storage.foldername(name))[2]))
  with check (bucket_id = 'pictures' and (storage.foldername(name))[1] = 'shared' and private.is_share_member((storage.foldername(name))[2]));
create policy "Delete shared pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'pictures' and (storage.foldername(name))[1] = 'shared' and private.is_share_member((storage.foldername(name))[2]));

-- ---------- live updates: the other person sees a change within seconds ----------

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'share_items') then
    alter publication supabase_realtime add table public.share_items;
  end if;
end $$;
