-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

-- Two users. Anonymous sign-ins are also role "authenticated".
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.local');

-- ---------------------------------------------------------------- Alice
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into public.receipts (id, store) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Lidl');
insert into public.items (name, category, expiry_date, receipt_id, expiry_source)
values ('  Lapte  Zuzu 1.5% ', 'dairy', current_date + 3, 'aaaaaaaa-0000-0000-0000-000000000001', 'suggested');
insert into public.favorites (name, category) values ('Pâine Albă', 'bakery');
insert into public.shopping_list (name, category, reason) values ('Ouă', 'dairy', 'favorite');

select is((select user_id from public.items limit 1),
  '11111111-1111-1111-1111-111111111111'::uuid, 'user_id defaults to the signed-in user');
select is((select product_key from public.items limit 1),
  'lapte zuzu 1.5%', 'product_key is trimmed, lower-cased and whitespace-collapsed');
select is((select product_key from public.favorites limit 1),
  'paine alba', 'product_key strips accents');
select is((select category::text from public.items limit 1), 'dairy', 'category stored');
select is((select status::text from public.items limit 1), 'active', 'new items are active');

update public.items set status = 'consumed';
select isnt((select status_changed_at from public.items limit 1), null,
  'status_changed_at is set when status changes');

select throws_ok(
  $$insert into public.items (name, category) values ('X', 'candy')$$,
  '23514', null, 'unknown category is rejected');
select throws_ok(
  $$insert into public.items (name, category) values ('   ', 'other')$$,
  '23514', null, 'blank name is rejected');
select throws_ok(
  $$insert into public.items (user_id, name, category)
    values ('22222222-2222-2222-2222-222222222222', 'Spoof', 'other')$$,
  '42501', null, 'cannot insert rows for another user');

-- ---------------------------------------------------------------- Bob
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is_empty($$select 1 from public.items$$, 'Bob cannot see Alice''s items');
select is_empty($$select 1 from public.receipts$$, 'Bob cannot see Alice''s receipts');
select is_empty($$select 1 from public.favorites$$, 'Bob cannot see Alice''s favourites');
select is_empty($$select 1 from public.shopping_list$$, 'Bob cannot see Alice''s shopping list');

select throws_ok(
  $$insert into public.items (name, category, receipt_id)
    values ('Steal', 'other', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null, 'Bob cannot attach Alice''s receipt to his item');

update public.items set name = 'hacked';
delete from public.items;

-- ---------------------------------------------------------------- Not signed in
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$select 1 from public.items$$, 'anonymous API key alone sees nothing');

-- ---------------------------------------------------------------- Back to Alice
reset role;
select is((select name from public.items where user_id = '11111111-1111-1111-1111-111111111111'),
  '  Lapte  Zuzu 1.5% ', 'Bob''s update and delete did not touch Alice''s item');

select * from finish();
rollback;
