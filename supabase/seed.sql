-- Demo seed data (issue #13). Loaded by `npx supabase db reset` (config: db.seed).
-- Creates one demo user with ~3 weeks of receipts, eaten and thrown-away items,
-- leftovers, favourites and a shopping list, so the shopping list and recipes look
-- smart on stage. All dates are relative to current_date, so the demo is always fresh.
--
-- Sign in as: demo@smartfridge.local / smartfridge-demo
-- Re-runnable on its own: it deletes the demo user first (everything else cascades).
--
-- What the demo user sees today (checked in supabase/tests/database/seed_demo.test.sql):
--   Shopping list suggestions: Lapte Zuzu (running out), Salată verde (running out,
--   "buy less"), Pâine albă (running out), Piept de pui (running out), then favourites
--   Cafea and Ciocolată neagră.
--   Fridge: chicken, spinach, milk, bread and Greek yoghurt expire tomorrow; tomatoes,
--   leftover soup in 2 days; sour cream in 3; one expired cottage cheese.

delete from auth.users where id = 'd0000000-0000-4000-8000-000000000001';

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000', 'd0000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'demo@smartfridge.local',
  extensions.crypt('smartfridge-demo', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"name":"Demo"}',
  now() - interval '22 days', now(), '', '', '', ''
);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values (
  'd0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001',
  'd0000000-0000-4000-8000-000000000001', 'email',
  '{"sub":"d0000000-0000-4000-8000-000000000001","email":"demo@smartfridge.local","email_verified":true}',
  now(), now() - interval '22 days', now()
);

-- ---------------------------------------------------------------- receipts
insert into public.receipts (id, user_id, store, purchase_date, status, created_at) values
  ('d1000000-0000-4000-8000-000000000021', 'd0000000-0000-4000-8000-000000000001', 'Lidl',       current_date - 21, 'parsed', current_date - 21 + time '18:10'),
  ('d1000000-0000-4000-8000-000000000017', 'd0000000-0000-4000-8000-000000000001', 'Kaufland',   current_date - 17, 'parsed', current_date - 17 + time '19:25'),
  ('d1000000-0000-4000-8000-000000000014', 'd0000000-0000-4000-8000-000000000001', 'Lidl',       current_date - 14, 'parsed', current_date - 14 + time '17:40'),
  ('d1000000-0000-4000-8000-000000000010', 'd0000000-0000-4000-8000-000000000001', 'Mega Image', current_date - 10, 'parsed', current_date - 10 + time '20:05'),
  ('d1000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000001', 'Lidl',       current_date - 7,  'parsed', current_date - 7  + time '18:30'),
  ('d1000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001', 'Kaufland',   current_date - 4,  'parsed', current_date - 4  + time '19:00'),
  ('d1000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Mega Image', current_date - 2,  'parsed', current_date - 2  + time '18:45');

-- ---------------------------------------------------------------- items
-- product_key is filled in by a trigger from name.
-- Columns: receipt day, raw receipt line, clean name, category, qty, unit, expiry (days from
-- today), status, days ago it was finished (null = still in the fridge).
insert into public.items (
  user_id, receipt_id, raw_name, name, category, quantity, unit,
  expiry_date, expiry_source, status, status_changed_at, is_leftover, added_at
)
select
  'd0000000-0000-4000-8000-000000000001',
  ('d1000000-0000-4000-8000-0000000000' || lpad(v.bought::text, 2, '0'))::uuid,
  v.raw_name, v.name, v.category, v.qty, v.unit,
  current_date + v.expires, 'suggested', v.status::public.item_status,
  case when v.finished is null then null else current_date - v.finished + time '20:00' end,
  false,
  current_date - v.bought + time '18:30'
from (values
  -- milk: bought every ~3-4 days → running out today
  (21, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',   -14, 'consumed', 18),
  (17, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',   -10, 'consumed', 14),
  (14, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',    -7, 'consumed', 11),
  (10, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',    -3, 'consumed', 7),
  ( 7, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',     0, 'consumed', 4),
  ( 4, 'LAPTE ZUZU 1.5% 1L',     'Lapte Zuzu 1.5%', 'dairy',   1,    'l',     1, 'active',   null),
  -- lettuce: weekly, thrown away 2 times out of 3 → running out + "buy less"
  (21, 'SALATA VERDE BUC',       'Salată verde',    'produce', 1,    'buc', -16, 'wasted',   15),
  (14, 'SALATA VERDE BUC',       'Salată verde',    'produce', 1,    'buc',  -9, 'wasted',   8),
  ( 7, 'SALATA VERDE BUC',       'Salată verde',    'produce', 1,    'buc',  -2, 'consumed', 3),
  -- bread: every ~6 days → running out in 2-3 days
  (17, 'PAINE ALBA FELIATA 500G','Pâine albă',      'bakery',  1,    'buc', -13, 'consumed', 13),
  (10, 'PAINE ALBA FELIATA 500G','Pâine albă',      'bakery',  1,    'buc',  -6, 'consumed', 5),
  ( 4, 'PAINE ALBA FELIATA 500G','Pâine albă',      'bakery',  1,    'buc',   1, 'active',   null),
  -- chicken: every 5 days → running out in 3 days; the current pack expires tomorrow
  ( 7, 'PIEPT PUI DEZOSAT 500G', 'Piept de pui',    'meat',    0.5,  'kg',   -3, 'consumed', 5),
  ( 2, 'PIEPT PUI DEZOSAT 500G', 'Piept de pui',    'meat',    0.5,  'kg',    1, 'active',   null),
  -- Greek yoghurt: favourite, still in the fridge → not suggested
  (14, 'IAURT GRECESC 10% 400G', 'Iaurt grecesc',   'dairy',   1,    'buc',  -4, 'consumed', 9),
  ( 7, 'IAURT GRECESC 10% 400G', 'Iaurt grecesc',   'dairy',   1,    'buc',   3, 'consumed', 3),
  ( 2, 'IAURT GRECESC 10% 400G', 'Iaurt grecesc',   'dairy',   1,    'buc',   1, 'active',   null),
  -- sour cream: bought 8 days apart, half thrown away → not due yet
  (10, 'SMANTANA 20% 200G',      'Smântână',        'dairy',   1,    'buc',  -1, 'wasted',   1),
  ( 2, 'SMANTANA 20% 200G',      'Smântână',        'dairy',   1,    'buc',   3, 'active',   null),
  -- single purchases still in the fridge
  ( 4, 'SPANAC BABY 250G',       'Spanac',          'produce', 0.25, 'kg',    1, 'active',   null),
  ( 4, 'ROSII CHERRY 500G',      'Roșii cherry',    'produce', 0.5,  'kg',    2, 'active',   null),
  (10, 'OUA M 10BUC',            'Ouă',             'dairy',   10,   'buc',  11, 'active',   null),
  (17, 'CASCAVAL DALIA 300G',    'Cașcaval',        'dairy',   1,    'buc',  12, 'active',   null),
  (10, 'BRANZA VACI 250G',       'Brânză de vaci',  'dairy',   1,    'buc',  -1, 'active',   null),
  (21, 'OREZ BOB ROTUND 1KG',    'Orez',            'pantry',  1,    'kg',  300, 'active',   null),
  (14, 'PASTE PENNE 500G',       'Paste penne',     'pantry',  1,    'buc', 400, 'active',   null),
  -- eaten single purchases (history)
  (21, 'BANANE KG',              'Banane',          'produce', 1.2,  'kg',  -15, 'consumed', 17),
  (14, 'MERE ROSII KG',          'Mere',            'produce', 1,    'kg',   -2, 'consumed', 6)
) as v(bought, raw_name, name, category, qty, unit, expires, status, finished);

-- leftover cooked at home two days ago (no receipt)
insert into public.items (user_id, name, category, quantity, unit, expiry_date, expiry_source, status, is_leftover, added_at)
values ('d0000000-0000-4000-8000-000000000001', 'Ciorbă de legume', 'ready-meals', 1, 'oală', current_date + 2, 'manual', 'active', true,
        current_date - 1 + time '21:00');

-- ---------------------------------------------------------------- favourites
insert into public.favorites (user_id, name, category, created_at) values
  ('d0000000-0000-4000-8000-000000000001', 'Lapte Zuzu 1.5%',   'dairy',  current_date - 20),
  ('d0000000-0000-4000-8000-000000000001', 'Iaurt grecesc',     'dairy',  current_date - 13),
  ('d0000000-0000-4000-8000-000000000001', 'Cafea',             'pantry', current_date - 20),
  ('d0000000-0000-4000-8000-000000000001', 'Ciocolată neagră',  'pantry', current_date - 6);

-- ---------------------------------------------------------------- shopping list
insert into public.shopping_list (user_id, name, category, reason, checked, created_at) values
  ('d0000000-0000-4000-8000-000000000001', 'Ulei de măsline', 'pantry', 'manual', false, current_date - 1),
  ('d0000000-0000-4000-8000-000000000001', 'Mere',            'produce', 'manual', true,  current_date - 6);
