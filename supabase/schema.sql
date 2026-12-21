-- Mis sitios: database schema for Supabase
-- Copyright (c) 2026 Victoria Carbonell Sánchez. Licensed under the PolyForm Strict License 1.0.0.
--
-- Run once in the Supabase SQL editor. Every table and the photos bucket are protected
-- by Row Level Security: each signed-in user can only read and write their own data.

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
