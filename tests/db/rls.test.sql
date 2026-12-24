-- Row Level Security tests: what each person can and cannot do, as the API would run it.
-- Run by tests/db/run.mjs on a fresh database with supabase-stub.sql and supabase/schema.sql.
-- Every check raises an error when the database does not behave as expected.
\set ON_ERROR_STOP 1
\set QUIET 1

create schema t;
grant usage on schema t to anon, authenticated;

-- The statement runs and touches exactly n rows (0 = silently filtered out by RLS).
create procedure t.rows(label text, q text, n int) language plpgsql as $$
declare got int;
begin
  execute q; get diagnostics got = row_count;
  if got <> n then raise exception '% : % rows, expected %', label, got, n; end if;
end $$;

-- The statement is refused (missing privilege, a policy check or a trigger).
create procedure t.denied(label text, q text) language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception '% : allowed, expected it to be refused', label;
end $$;

-- The query returns exactly n rows.
create procedure t.sees(label text, q text, n int) language plpgsql as $$
declare got int;
begin
  execute 'select count(*) from (' || q || ') x' into got;
  if got <> n then raise exception '% : sees %, expected %', label, got, n; end if;
end $$;

create procedure t.as_user(u text, name text) language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'email', lower(name) || '@x.es',
    'user_metadata', json_build_object('full_name', name))::text, false);
end $$;
grant execute on all procedures in schema t to anon, authenticated;

set role authenticated;

-- Personal data -------------------------------------------------------------------
call t.as_user('11111111-1111-1111-1111-111111111111', 'Ana');
call t.rows('Ana saves a place', $$insert into places (id, name) values ('a1', 'Casa Pepe')$$, 1);
call t.rows('Ana saves a type', $$insert into categories (id, name) values ('rest', 'Restaurants')$$, 1);
call t.rows('Ana saves a plan', $$insert into plans (id, name) values ('pl1', 'Saturday')$$, 1);
call t.denied('Ana saves a place as Bea',
  $$insert into places (user_id, id, name) values ('22222222-2222-2222-2222-222222222222', 'x', 'X')$$);
call t.rows('Ana uploads a photo to her folder',
  $$insert into storage.objects (bucket_id, name) values ('photos', '11111111-1111-1111-1111-111111111111/a1.jpg')$$, 1);
call t.denied('Ana uploads a photo to Bea''s folder',
  $$insert into storage.objects (bucket_id, name) values ('photos', '22222222-2222-2222-2222-222222222222/x.jpg')$$);

call t.as_user('22222222-2222-2222-2222-222222222222', 'Bea');
call t.sees('Bea reads Ana''s places', 'select * from places', 0);
call t.sees('Bea reads Ana''s types', 'select * from categories', 0);
call t.sees('Bea reads Ana''s plans', 'select * from plans', 0);
call t.sees('Bea reads Ana''s photos', 'select * from storage.objects', 0);
call t.rows('Bea edits Ana''s place', $$update places set name = 'hacked'$$, 0);
call t.rows('Bea deletes Ana''s place', 'delete from places', 0);
call t.rows('Bea deletes Ana''s photo', 'delete from storage.objects', 0);
call t.rows('Bea takes Ana''s place for herself',
  $$update places set user_id = '22222222-2222-2222-2222-222222222222'$$, 0);

-- Shared lists --------------------------------------------------------------------
call t.as_user('11111111-1111-1111-1111-111111111111', 'Ana');
call t.rows('Ana creates a list',
  $$insert into shared_lists (id, name, code) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Dinners', '0123456789abcdef0123')$$, 1);
call t.sees('Ana is a member of her list', 'select * from shared_members', 1);
call t.rows('Ana adds a place pretending to be Bea',
  $$insert into shared_places (list_id, id, name, by_name, added_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'sp1', 'Bar Pepe', 'Bea', '22222222-2222-2222-2222-222222222222')$$, 1);
call t.sees('the place is signed as Ana anyway',
  $$select * from shared_places where added_by = '11111111-1111-1111-1111-111111111111' and by_name = 'Ana'$$, 1);
call t.denied('Ana creates a list owned by Bea',
  $$insert into shared_lists (name, code, owner) values ('X', 'aaaaaaaaaaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222')$$);
call t.denied('Ana creates a list with a badly formed code',
  $$insert into shared_lists (name, code) values ('X', 'NOT-HEX!')$$);

call t.as_user('22222222-2222-2222-2222-222222222222', 'Bea');
call t.sees('Bea, not a member, reads lists', 'select * from shared_lists', 0);
call t.sees('Bea, not a member, reads places', 'select * from shared_places', 0);
call t.sees('Bea, not a member, reads members', 'select * from shared_members', 0);
call t.denied('Bea adds herself as a member',
  $$insert into shared_members (list_id, user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Bea')$$);
call t.denied('Bea adds a place to Ana''s list',
  $$insert into shared_places (list_id, id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'spx', 'Hack')$$);
call t.rows('Bea renames Ana''s list', $$update shared_lists set name = 'hacked'$$, 0);
call t.rows('Bea deletes Ana''s list', 'delete from shared_lists', 0);
call t.denied('Bea joins with a wrong code', $$select join_shared_list('ffffffffffffffffffff', 'Bea')$$);
call t.rows('Bea joins with the right code', $$select join_shared_list('0123456789abcdef0123', 'Bea')$$, 1);
call t.sees('Bea, now a member, reads the list', 'select * from shared_lists', 1);
call t.sees('Bea, now a member, reads its places', 'select * from shared_places', 1);
call t.rows('Bea joins again', $$select join_shared_list('0123456789abcdef0123', 'Bea')$$, 1);
call t.sees('joining twice adds no second member', 'select * from shared_members', 2);
call t.rows('Bea adds a place', $$insert into shared_places (list_id, id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'sp2', 'Café Bea')$$, 1);
call t.rows('Bea deletes Ana''s place', $$delete from shared_places where id = 'sp1'$$, 0);
call t.denied('Bea edits Ana''s place', $$update shared_places set name = 'x' where id = 'sp1'$$);
call t.rows('Bea renames the list', $$update shared_lists set name = 'hacked'$$, 0);
call t.rows('Bea changes the invite code', $$update shared_lists set code = 'bbbbbbbbbbbbbbbbbbbb'$$, 0);
call t.rows('Bea removes Ana, the owner', $$delete from shared_members where user_id = '11111111-1111-1111-1111-111111111111'$$, 0);
call t.denied('Bea moves her membership to another list',
  $$update shared_members set list_id = 'aaaaaaaa-0000-0000-0000-000000000002' where user_id = '22222222-2222-2222-2222-222222222222'$$);
call t.rows('Bea renames herself', $$update shared_members set name = 'Bea G' where user_id = '22222222-2222-2222-2222-222222222222'$$, 1);
call t.rows('Bea renames Ana', $$update shared_members set name = 'x' where user_id = '11111111-1111-1111-1111-111111111111'$$, 0);
call t.rows('Bea deletes her own place', $$delete from shared_places where id = 'sp2'$$, 1);

call t.as_user('33333333-3333-3333-3333-333333333333', 'Carla');
call t.rows('Carla creates a private list',
  $$insert into shared_lists (id, name, code) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Private', 'cccccccccccccccccccc')$$, 1);
call t.as_user('22222222-2222-2222-2222-222222222222', 'Bea');
call t.sees('Bea reads Carla''s list', $$select * from shared_lists where id = 'aaaaaaaa-0000-0000-0000-000000000002'$$, 0);
call t.sees('Bea asks whether she is in Carla''s list',
  $$select 1 where public.is_list_member('aaaaaaaa-0000-0000-0000-000000000002')$$, 0);

call t.as_user('11111111-1111-1111-1111-111111111111', 'Ana');
call t.denied('Ana gives her list to Bea', $$update shared_lists set owner = '22222222-2222-2222-2222-222222222222'$$);
call t.rows('Ana, the owner, cannot leave her own list', $$delete from shared_members where user_id = '11111111-1111-1111-1111-111111111111'$$, 0);
call t.rows('Ana changes the invite code', $$update shared_lists set code = 'dddddddddddddddddddd'$$, 1);
call t.as_user('33333333-3333-3333-3333-333333333333', 'Carla');
call t.denied('Carla joins with the old code', $$select join_shared_list('0123456789abcdef0123', 'Carla')$$);
call t.as_user('11111111-1111-1111-1111-111111111111', 'Ana');
call t.rows('Ana removes Bea', $$delete from shared_members where user_id = '22222222-2222-2222-2222-222222222222'$$, 1);
call t.as_user('22222222-2222-2222-2222-222222222222', 'Bea');
call t.sees('Bea, removed, reads lists', 'select * from shared_lists', 0);
call t.as_user('11111111-1111-1111-1111-111111111111', 'Ana');
call t.rows('Ana deletes her list', 'delete from shared_lists', 1);
reset role;
call t.sees('deleting a list deletes its places', 'select * from shared_places', 0);

-- Not signed in -------------------------------------------------------------------
set role anon;
call t.denied('anonymous reads places', 'select * from places');
call t.denied('anonymous reads lists', 'select * from shared_lists');
call t.denied('anonymous joins a list', $$select join_shared_list('cccccccccccccccccccc', 'x')$$);
reset role;

\echo 'RLS: all checks passed'
