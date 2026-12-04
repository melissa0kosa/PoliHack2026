-- pgTAP tests for public.suggest_shopping_list() (issue #11).
-- Run with: npx supabase test db   (needs the schema migration from #3)
-- Every case uses its own user, so the cases do not see each other's rows.
begin;
select plan(11);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000005'), ('00000000-0000-0000-0000-000000000006'),
  ('00000000-0000-0000-0000-000000000007'), ('00000000-0000-0000-0000-000000000008'),
  ('00000000-0000-0000-0000-000000000009'), ('00000000-0000-0000-0000-000000000010'),
  ('00000000-0000-0000-0000-000000000011');

-- Result of the function for one user as text: "name|reason|hint;..."
create function pg_temp.suggestions_for(p_user int) returns text
language plpgsql as $$
declare result text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', format('00000000-0000-0000-0000-%s', lpad(p_user::text, 12, '0')), 'role', 'authenticated')::text,
    true);
  select string_agg(format('%s|%s|%s', s.name, s.reason, coalesce(s.hint, '')), ';')
    into result
    from public.suggest_shopping_list('2026-12-04') s;
  return result;
end $$;

-- 1. favourite not in the fridge
insert into public.favorites (user_id, product_key, name, category) values
  ('00000000-0000-0000-0000-000000000001', 'iaurt', 'Iaurt', 'dairy');
select is(pg_temp.suggestions_for(1), 'Iaurt|favorite|', 'favourite not in the fridge is suggested');

-- 2. favourite already active in the fridge (a leftover with the same key does not count)
insert into public.favorites (user_id, product_key, name, category) values
  ('00000000-0000-0000-0000-000000000002', 'iaurt', 'Iaurt', 'dairy'),
  ('00000000-0000-0000-0000-000000000002', 'ciorba', 'Ciorbă', 'ready-meals');
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000002', 'Iaurt', 'iaurt', 'dairy', 'active', false, '2026-12-03', '2026-12-10'),
  ('00000000-0000-0000-0000-000000000002', 'Ciorbă', 'ciorba', 'ready-meals', 'active', true, '2026-12-03', '2026-12-06');
select is(pg_temp.suggestions_for(2), 'Ciorbă|favorite|', 'favourite in the fridge is skipped; leftovers do not count');

-- 3. bought every 5 days, last 2 days ago -> runs out in 3 days
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000003', 'Lapte Zuzu', 'lapte zuzu', 'dairy', 'consumed', false, '2026-11-22', '2026-11-29'),
  ('00000000-0000-0000-0000-000000000003', 'Lapte Zuzu', 'lapte zuzu', 'dairy', 'consumed', false, '2026-11-27', '2026-12-04'),
  ('00000000-0000-0000-0000-000000000003', 'Lapte Zuzu', 'lapte zuzu', 'dairy', 'active',   false, '2026-12-02', '2026-12-09');
select is(pg_temp.suggestions_for(3), 'Lapte Zuzu|runningOut|', 'regular product due within 3 days is runningOut');

-- 4. bought 20 and 2 days ago -> runs out in 16 days
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000004', 'Unt', 'unt', 'dairy', 'consumed', false, '2026-11-14', '2026-12-14'),
  ('00000000-0000-0000-0000-000000000004', 'Unt', 'unt', 'dairy', 'active',   false, '2026-12-02', '2027-01-02');
select is(pg_temp.suggestions_for(4), null, 'product not due within 3 days is not suggested');

-- 5. one purchase only (three units on the same day) -> never runningOut
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000005', 'Ouă', 'oua', 'dairy', 'consumed', false, '2026-11-29 10:00', '2026-12-10'),
  ('00000000-0000-0000-0000-000000000005', 'Ouă', 'oua', 'dairy', 'consumed', false, '2026-11-29 10:00', '2026-12-10'),
  ('00000000-0000-0000-0000-000000000005', 'Ouă', 'oua', 'dairy', 'consumed', false, '2026-11-29 10:00', '2026-12-10');
select is(pg_temp.suggestions_for(5), null, 'several units on one receipt count as one purchase');

-- 6. wasted half the time -> buy less hint
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000006', 'Salată', 'salata', 'produce', 'wasted',   false, '2026-11-26', '2026-11-30'),
  ('00000000-0000-0000-0000-000000000006', 'Salată', 'salata', 'produce', 'consumed', false, '2026-11-30', '2026-12-04');
select is(pg_temp.suggestions_for(6), 'Salată|runningOut|buy less', 'product wasted >= 50% gets the buy less hint');

-- 7. wasted less than half the time -> no hint
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000007', 'Salată', 'salata', 'produce', 'wasted',   false, '2026-11-25', '2026-11-29'),
  ('00000000-0000-0000-0000-000000000007', 'Salată', 'salata', 'produce', 'consumed', false, '2026-11-28', '2026-12-02'),
  ('00000000-0000-0000-0000-000000000007', 'Salată', 'salata', 'produce', 'consumed', false, '2026-12-01', '2026-12-05');
select is(pg_temp.suggestions_for(7), 'Salată|runningOut|', 'product wasted < 50% gets no hint');

-- 8. products already on the shopping list (not checked) are skipped
insert into public.favorites (user_id, product_key, name, category) values
  ('00000000-0000-0000-0000-000000000008', 'iaurt', 'Iaurt', 'dairy');
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000008', 'Lapte', 'lapte', 'dairy', 'consumed', false, '2026-11-28', '2026-12-04'),
  ('00000000-0000-0000-0000-000000000008', 'Lapte', 'lapte', 'dairy', 'consumed', false, '2026-12-01', '2026-12-07');
insert into public.shopping_list (user_id, name, product_key, category, reason, checked) values
  ('00000000-0000-0000-0000-000000000008', 'Lapte', 'lapte', 'dairy', 'manual', false),
  ('00000000-0000-0000-0000-000000000008', 'Iaurt', 'iaurt', 'dairy', 'manual', false);
select is(pg_temp.suggestions_for(8), null, 'products already on the shopping list are skipped');

-- 9. favourite that is also runningOut appears once; overdue first, favourites alphabetically
insert into public.favorites (user_id, product_key, name, category) values
  ('00000000-0000-0000-0000-000000000009', 'zahar', 'Zahăr', 'pantry'),
  ('00000000-0000-0000-0000-000000000009', 'cafea', 'Cafea', 'pantry'),
  ('00000000-0000-0000-0000-000000000009', 'paine', 'Pâine', 'bakery');
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date) values
  ('00000000-0000-0000-0000-000000000009', 'Pâine', 'paine', 'bakery', 'consumed', false, '2026-11-30', '2026-12-03'),
  ('00000000-0000-0000-0000-000000000009', 'Pâine', 'paine', 'bakery', 'consumed', false, '2026-12-02', '2026-12-05'),
  ('00000000-0000-0000-0000-000000000009', 'Cașcaval', 'cascaval', 'dairy', 'consumed', false, '2026-11-24', '2026-12-10'),
  ('00000000-0000-0000-0000-000000000009', 'Cașcaval', 'cascaval', 'dairy', 'consumed', false, '2026-11-28', '2026-12-14');
select is(pg_temp.suggestions_for(9),
  'Cașcaval|runningOut|;Pâine|runningOut|;Cafea|favorite|;Zahăr|favorite|',
  'overdue first, then due, then favourites alphabetically; no duplicates');

-- 10. purchase date comes from the receipt when there is one
insert into public.receipts (id, user_id, image_path, store, purchase_date, status) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', 'r1.jpg', 'Lidl', '2026-11-28', 'parsed'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000010', 'r2.jpg', 'Lidl', '2026-12-01', 'parsed');
insert into public.items (user_id, name, product_key, category, status, is_leftover, added_at, expiry_date, receipt_id) values
  ('00000000-0000-0000-0000-000000000010', 'Kefir', 'kefir', 'dairy', 'consumed', false, '2026-12-04', '2026-12-10', '10000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000010', 'Kefir', 'kefir', 'dairy', 'consumed', false, '2026-12-04', '2026-12-10', '10000000-0000-0000-0000-000000000002');
select is(pg_temp.suggestions_for(10), 'Kefir|runningOut|', 'receipt purchase_date is used instead of added_at');

-- 11. a user never sees other users' history
select is(pg_temp.suggestions_for(11), null, 'a user with no data gets no suggestions');

select * from finish();
rollback;
