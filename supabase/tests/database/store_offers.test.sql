-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'offers@test.local');
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select ok((select count(*) from public.offers) > 0, 'signed-in users can read offers');
select throws_ok(
  $$insert into public.offers (store, title, match_keys, price, valid_from, valid_to)
    values ('X', 'Hack', '{lapte}', 0.01, current_date, current_date)$$,
  '42501', null, 'users cannot add offers');

select is(
  (select store from public.find_offers(array['lapte zuzu 1.5%']) limit 1),
  'Lidl', 'milk matches, biggest discount first (Lidl 21% before Kaufland 16%)');
select is(
  (select count(*)::int from public.find_offers(array['lapte zuzu 1.5%'])),
  2, 'expired offers are not returned');
select is(
  (select discount_pct from public.find_offers(array['cafea'])),
  25, 'discount percentage is computed');
select is_empty(
  $$select 1 from public.find_offers(array['laptop'])$$,
  'keywords match whole words only (lapte does not match laptop)');
select is(
  (select count(distinct product_key)::int from public.find_offers(array['oua', 'mere', 'ulei de masline', 'detergent'])),
  3, 'several products at once; products without offers are left out');
select is_empty(
  $$select 1 from public.find_offers(array['cafea'], current_date + 60)$$,
  'offers end after valid_to');

reset role;
set local role anon;
select is_empty($$select 1 from public.offers$$, 'not signed in: no offers');

select * from finish();
rollback;
