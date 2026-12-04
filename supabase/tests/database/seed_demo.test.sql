-- Checks the demo data from supabase/seed.sql (issue #13) and runs the shopping list
-- rules on it (issue #11). Run with: npx supabase test db  (after npx supabase db reset)
begin;
select plan(6);

select set_config('request.jwt.claims',
  '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.receipts where user_id = 'd0000000-0000-4000-8000-000000000001'),
  7, 'demo user has 7 receipts over 3 weeks');

select is(
  (select encrypted_password = extensions.crypt('smartfridge-demo', encrypted_password)
     from auth.users where email = 'demo@smartfridge.local'),
  true, 'demo user can sign in with the documented password');

select is(
  (select count(distinct product_key)::int from public.items
    where user_id = 'd0000000-0000-4000-8000-000000000001' and name = 'Lapte Zuzu 1.5%'),
  1, 'repeat purchases share one product_key');

select is(
  (select string_agg(format('%s|%s|%s', s.name, s.reason, coalesce(s.hint, '')), ';')
     from public.suggest_shopping_list() s),
  'Lapte Zuzu 1.5%|runningOut|;Salată verde|runningOut|buy less;Pâine albă|runningOut|;'
    || 'Piept de pui|runningOut|;Cafea|favorite|;Ciocolată neagră|favorite|',
  'shopping list suggestions for the demo user');

select is(
  (select count(*)::int from public.items
    where user_id = 'd0000000-0000-4000-8000-000000000001'
      and status = 'active' and expiry_date between current_date and current_date + 3),
  8, 'eight items expire within 3 days, so recipes have something to rescue');

select is(
  (select count(*)::int from public.items
    where user_id = 'd0000000-0000-4000-8000-000000000001'
      and status = 'active' and expiry_date < current_date),
  1, 'one expired item shows the red state');

select * from finish();
rollback;
