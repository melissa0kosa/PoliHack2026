-- Store offers (issue #14, stretch).
-- No Romanian supermarket has a public API, so this is a hand-made list of weekly
-- offers. Real retailer feeds (or paid placements) would fill the same table later.
-- Offers are shared by all users: everyone signed in can read them, nobody can write
-- them through the API (only migrations / the dashboard).

create table public.offers (
  id          bigint generated always as identity primary key,
  store       text not null,
  title       text not null,
  -- Lower-case, accent-free words; an offer matches a product whose product_key
  -- contains one of them as whole words (e.g. 'lapte' matches 'lapte zuzu 1.5%').
  match_keys  text[] not null check (cardinality(match_keys) > 0),
  price       numeric(8, 2) not null check (price > 0),
  old_price   numeric(8, 2) check (old_price is null or old_price > price),
  unit        text,
  valid_from  date not null,
  valid_to    date not null,
  check (valid_to >= valid_from)
);

alter table public.offers enable row level security;

create policy "signed-in users can read offers" on public.offers
  for select to authenticated
  using (true);

-- Best current offers for the given product keys, biggest discount first.
create or replace function public.find_offers(p_product_keys text[], p_today date default current_date)
returns table (
  product_key  text,
  store        text,
  title        text,
  price        numeric,
  old_price    numeric,
  discount_pct integer,
  valid_to     date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    k.product_key,
    o.store,
    o.title,
    o.price,
    o.old_price,
    case when o.old_price is null then null
         else round(100 * (o.old_price - o.price) / o.old_price)::integer end,
    o.valid_to
  from unnest(p_product_keys) as k(product_key)
  join public.offers o
    on p_today between o.valid_from and o.valid_to
   and exists (
     select 1 from unnest(o.match_keys) m(word)
     where ' ' || k.product_key || ' ' like '% ' || m.word || ' %'
   )
  order by k.product_key, (o.old_price - o.price) / coalesce(o.old_price, o.price) desc nulls last, o.price;
$$;

-- Demo offers: valid for two weeks from when the migration runs (fine for the hackathon;
-- a real feed would refresh them weekly).
insert into public.offers (store, title, match_keys, price, old_price, unit, valid_from, valid_to) values
  ('Lidl',       'Lapte Pilos 1.5% 1L',              '{lapte}',                    5.49, 6.99,  'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Lapte Zuzu 1.5% 1L',               '{lapte}',                    6.29, 7.49,  'buc', current_date - 1, current_date + 14),
  ('Mega Image', 'Iaurt grecesc Olympus 2% 150g',    '{iaurt}',                    3.99, 5.29,  'buc', current_date - 1, current_date + 14),
  ('Lidl',       'Ouă de găină M, 10 buc',           '{oua}',                     11.99, 14.49, 'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Cafea Jacobs Kronung 500g',        '{cafea}',                   29.99, 39.99, 'buc', current_date - 1, current_date + 14),
  ('Mega Image', 'Ciocolată neagră Heidi 70% 80g',   '{ciocolata}',                5.49, 7.99,  'buc', current_date - 1, current_date + 14),
  ('Lidl',       'Ulei de măsline extravirgin 750ml','{ulei,masline}',            34.99, 44.99, 'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Mere Golden, kg',                  '{mere}',                     3.99, 5.49,  'kg',  current_date - 1, current_date + 14),
  ('Mega Image', 'Banane, kg',                       '{banane}',                   5.99, 7.49,  'kg',  current_date - 1, current_date + 14),
  ('Lidl',       'Piept de pui, kg',                 '{pui}',                     24.99, 29.99, 'kg',  current_date - 1, current_date + 14),
  ('Kaufland',   'Roșii cherry 500g',                '{rosii}',                    7.99, 10.99, 'buc', current_date - 1, current_date + 14),
  ('Mega Image', 'Spanac baby 125g',                 '{spanac}',                   5.49, 6.99,  'buc', current_date - 1, current_date + 14),
  ('Lidl',       'Cașcaval Pilos 400g',              '{cascaval}',                15.99, 19.99, 'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Brânză de vaci 250g',              '{branza}',                   6.49, 7.99,  'buc', current_date - 1, current_date + 14),
  ('Mega Image', 'Smântână 20% 200g',                '{smantana}',                 4.49, 5.79,  'buc', current_date - 1, current_date + 14),
  ('Lidl',       'Paste penne Combino 500g',         '{paste,penne,spaghete}',     3.49, 4.49,  'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Orez bob lung 1kg',                '{orez}',                     6.99, 8.99,  'buc', current_date - 1, current_date + 14),
  ('Mega Image', 'Pâine albă feliată 500g',          '{paine}',                    4.99, 5.99,  'buc', current_date - 1, current_date + 14),
  ('Lidl',       'Salată verde',                     '{salata}',                   2.99, 3.99,  'buc', current_date - 1, current_date + 14),
  ('Kaufland',   'Lapte bătut 900g (ofertă expirată)','{lapte}',                   3.49, 4.99,  'buc', current_date - 30, current_date - 16);
