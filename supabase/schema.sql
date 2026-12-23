-- Mis sitios: database schema for Supabase
-- Copyright (c) 2026 Victoria Carbonell Sánchez. Licensed under the PolyForm Strict License 1.0.0.
--
-- Run it in the Supabase SQL editor. It is safe to run again after an update: it only adds
-- what is missing and never deletes data.
-- Every table and the photos bucket are protected by Row Level Security: each signed-in user
-- can only read and write their own data, and a shared list only its members.

-- Places ---------------------------------------------------------------------
create table if not exists public.places (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id        text not null,
  name      text not null default '',
  cat       text,
  rating    smallint not null default 0 check (rating between 0 and 5),
  status    text not null default 'want' check (status in ('want', 'been')),
  web       text,
  gmaps     text,
  source    text,                       -- reel / TikTok where the place was found
  notes     text,
  address   text,
  city      text,
  region    text,
  country   text,
  lat       double precision,
  lng       double precision,
  who       text,                       -- who recommended it
  visited   text,                       -- date of the visit, YYYY-MM-DD
  again     text,                       -- would go back: '', 'yes' or 'no'
  hours     text,                       -- opening hours, OSM syntax
  tags      jsonb not null default '[]'::jsonb,  -- free labels, e.g. ["terraza", "admite perros"]
  price     smallint not null default 0 check (price between 0 and 4),  -- 0 = not set, 1-4 = € to €€€€
  dishes    text,                       -- what to order
  starts    text,                       -- only on from this date, YYYY-MM-DD
  ends      text,                       -- only on until this date, YYYY-MM-DD
  photos    jsonb not null default '[]'::jsonb,  -- photo keys, cover first (<user_id>/<key>.jpg)
  photo_v   bigint not null default 0,  -- 1 if it has photos (rows from the one-photo version: key = id)
  created   bigint not null default 0,  -- epoch ms
  updated   bigint not null default 0,  -- epoch ms, last write wins
  deleted   boolean not null default false,
  primary key (user_id, id)
);

-- Columns added after the first version (safe to run again on an existing database).
alter table public.places add column if not exists who     text;
alter table public.places add column if not exists visited text;
alter table public.places add column if not exists again   text;
alter table public.places add column if not exists hours   text;
alter table public.places add column if not exists photos  jsonb not null default '[]'::jsonb;
alter table public.places add column if not exists tags    jsonb not null default '[]'::jsonb;
alter table public.places add column if not exists price   smallint not null default 0 check (price between 0 and 4);
alter table public.places add column if not exists dishes  text;
alter table public.places add column if not exists starts  text;
alter table public.places add column if not exists ends    text;

-- Categories -----------------------------------------------------------------
create table if not exists public.categories (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id        text not null,
  name      text not null default '',
  color     text not null default '#94a3b8',
  emoji     text,
  position  integer not null default 0,
  updated   bigint not null default 0,
  deleted   boolean not null default false,
  primary key (user_id, id)
);

-- Plans ------------------------------------------------------------------------
create table if not exists public.plans (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id        text not null,
  name      text not null default '',
  date      text not null default '',                -- YYYY-MM-DD or ''
  items     jsonb not null default '[]'::jsonb,      -- place ids in visiting order
  updated   bigint not null default 0,
  deleted   boolean not null default false,
  primary key (user_id, id)
);

-- Row Level Security -----------------------------------------------------------
alter table public.places     enable row level security;
alter table public.categories enable row level security;
alter table public.plans      enable row level security;

drop policy if exists "Users manage their own places" on public.places;
create policy "Users manage their own places" on public.places
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own categories" on public.categories;
create policy "Users manage their own categories" on public.categories
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own plans" on public.plans;
create policy "Users manage their own plans" on public.plans
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.places, public.categories, public.plans from anon;
grant select, insert, update, delete on public.places, public.categories, public.plans to authenticated;

-- Photos (private bucket, one folder per user: <user_id>/<photo_key>.jpg) --------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "Users read their own photos" on storage.objects;
create policy "Users read their own photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users upload their own photos" on storage.objects;
create policy "Users upload their own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users replace their own photos" on storage.objects;
create policy "Users replace their own photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete their own photos" on storage.objects;
create policy "Users delete their own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Shared lists ---------------------------------------------------------------------
-- Lists that several people add places to. Only members can read a list. People join with
-- its invite link, which carries `code`, through join_shared_list(); the owner can change the
-- code, so the old link stops working. Places are copies: photos are never shared.
create table if not exists public.shared_lists (
  id       uuid primary key default gen_random_uuid(),
  owner    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name     text not null check (char_length(name) between 1 and 80),
  emoji    text not null default '👯' check (char_length(emoji) <= 16),
  code     text not null unique check (code ~ '^[a-f0-9]{16,64}$'),
  created  timestamptz not null default now()
);

create table if not exists public.shared_members (
  list_id  uuid not null references public.shared_lists (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  name     text not null default '' check (char_length(name) <= 60),
  joined   timestamptz not null default now(),
  primary key (list_id, user_id)
);

create table if not exists public.shared_places (
  list_id   uuid not null references public.shared_lists (id) on delete cascade,
  id        text not null check (char_length(id) <= 40),
  added_by  uuid default auth.uid() references auth.users (id) on delete set null,
  by_name   text not null default '' check (char_length(by_name) <= 60),
  name      text not null check (char_length(name) between 1 and 120),
  cat_name  text not null default '' check (char_length(cat_name) <= 60),
  emoji     text not null default '📍' check (char_length(emoji) <= 16),
  color     text not null default '#94a3b8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  lat       double precision check (lat between -90 and 90),
  lng       double precision check (lng between -180 and 180),
  address   text not null default '' check (char_length(address) <= 200),
  city      text not null default '' check (char_length(city) <= 100),
  region    text not null default '' check (char_length(region) <= 100),
  country   text not null default '' check (char_length(country) <= 100),
  gmaps     text not null default '' check (char_length(gmaps) <= 2000),
  web       text not null default '' check (char_length(web) <= 500),
  hours     text not null default '' check (char_length(hours) <= 300),
  price     smallint not null default 0 check (price between 0 and 4),
  tags      jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array' and jsonb_array_length(tags) <= 15),
  notes     text not null default '' check (char_length(notes) <= 2000),
  dishes    text not null default '' check (char_length(dishes) <= 2000),
  created   timestamptz not null default now(),
  primary key (list_id, id)
);
create index if not exists shared_members_user_idx on public.shared_members (user_id);

-- Helpers for the policies. SECURITY DEFINER so a policy on shared_members can ask who is a
-- member without the policy calling itself. They only answer about the signed-in user.
create or replace function public.is_list_member(l uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shared_members m where m.list_id = l and m.user_id = (select auth.uid()));
$$;
create or replace function public.is_list_owner(l uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shared_lists s where s.id = l and s.owner = (select auth.uid()));
$$;

-- Whoever creates a list is its first member.
create or replace function public.shared_list_owner_joins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shared_members (list_id, user_id, name)
  values (new.id, new.owner, left(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name', split_part(auth.jwt() ->> 'email', '@', 1), ''), 60))
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists shared_list_owner_joins on public.shared_lists;
create trigger shared_list_owner_joins after insert on public.shared_lists
  for each row execute function public.shared_list_owner_joins();

-- The owner cannot be changed (a list cannot be handed to someone else by mistake).
create or replace function public.shared_list_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner <> old.owner then raise exception 'The owner of a list cannot be changed'; end if;
  return new;
end $$;
drop trigger if exists shared_list_keep_owner on public.shared_lists;
create trigger shared_list_keep_owner before update on public.shared_lists
  for each row execute function public.shared_list_keep_owner();

-- A shared place is signed by its author's member name, whatever the app sends.
create or replace function public.shared_place_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.added_by := (select auth.uid());
  new.by_name := coalesce((select m.name from public.shared_members m where m.list_id = new.list_id and m.user_id = new.added_by), '');
  new.created := now();
  return new;
end $$;
drop trigger if exists shared_place_author on public.shared_places;
create trigger shared_place_author before insert on public.shared_places
  for each row execute function public.shared_place_author();

-- Join a list with the code from its invite link. Returns the list id; fails if the code is wrong.
create or replace function public.join_shared_list(p_code text, p_name text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare l uuid;
begin
  if (select auth.uid()) is null then raise exception 'Not signed in'; end if;
  select id into l from public.shared_lists where code = p_code;
  if l is null then raise exception 'Invalid invite code'; end if;
  insert into public.shared_members (list_id, user_id, name)
  values (l, (select auth.uid()), left(coalesce(nullif(trim(p_name), ''), split_part(auth.jwt() ->> 'email', '@', 1), ''), 60))
  on conflict (list_id, user_id) do nothing;
  return l;
end $$;

alter table public.shared_lists   enable row level security;
alter table public.shared_members enable row level security;
alter table public.shared_places  enable row level security;

drop policy if exists "Members read their lists" on public.shared_lists;
create policy "Members read their lists" on public.shared_lists
  for select to authenticated
  using (owner = (select auth.uid()) or public.is_list_member(id));
drop policy if exists "Users create lists they own" on public.shared_lists;
create policy "Users create lists they own" on public.shared_lists
  for insert to authenticated
  with check (owner = (select auth.uid()));
drop policy if exists "Owners update their lists" on public.shared_lists;
create policy "Owners update their lists" on public.shared_lists
  for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));
drop policy if exists "Owners delete their lists" on public.shared_lists;
create policy "Owners delete their lists" on public.shared_lists
  for delete to authenticated
  using (owner = (select auth.uid()));

-- Members are added only by the trigger and join_shared_list(), never inserted directly.
drop policy if exists "Members see who else is in" on public.shared_members;
create policy "Members see who else is in" on public.shared_members
  for select to authenticated
  using (public.is_list_member(list_id));
drop policy if exists "Members change their own name" on public.shared_members;
create policy "Members change their own name" on public.shared_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- You can leave a list (unless you own it: delete it instead), and its owner can remove you.
drop policy if exists "Members leave, owners remove" on public.shared_members;
create policy "Members leave, owners remove" on public.shared_members
  for delete to authenticated
  using ((user_id = (select auth.uid()) and not public.is_list_owner(list_id))
      or (public.is_list_owner(list_id) and user_id <> (select auth.uid())));

drop policy if exists "Members read the places" on public.shared_places;
create policy "Members read the places" on public.shared_places
  for select to authenticated
  using (public.is_list_member(list_id));
drop policy if exists "Members add places as themselves" on public.shared_places;
create policy "Members add places as themselves" on public.shared_places
  for insert to authenticated
  with check (public.is_list_member(list_id) and added_by = (select auth.uid()));
-- A place can be removed by whoever added it or by the list's owner. Nobody edits someone else's.
drop policy if exists "Authors and owners remove places" on public.shared_places;
create policy "Authors and owners remove places" on public.shared_places
  for delete to authenticated
  using (public.is_list_member(list_id) and (added_by = (select auth.uid()) or public.is_list_owner(list_id)));

-- Supabase grants every privilege on new tables by default: take them all back and give only
-- what the app needs. A member can only rename themselves (moving their row to another list
-- would let them in without an invite), and nobody edits a shared place.
revoke all on public.shared_lists, public.shared_members, public.shared_places from anon, authenticated;
grant select, insert, delete on public.shared_lists to authenticated;
grant update (name, emoji, code) on public.shared_lists to authenticated;
grant select, delete on public.shared_members to authenticated;
grant update (name) on public.shared_members to authenticated;
grant select, insert, delete on public.shared_places to authenticated;
revoke execute on function public.join_shared_list(text, text) from public, anon;
grant execute on function public.join_shared_list(text, text) to authenticated;
revoke execute on function public.is_list_member(uuid), public.is_list_owner(uuid) from public, anon;
grant execute on function public.is_list_member(uuid), public.is_list_owner(uuid) to authenticated;
