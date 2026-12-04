-- Smart Fridge initial schema (issue #3).
-- Every table is owned by one user (user_id = auth.uid()); row-level security
-- makes sure users (including anonymous sign-ins) only ever see their own rows.

create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.item_status as enum ('active', 'consumed', 'wasted');
create type public.expiry_source as enum ('manual', 'suggested');
create type public.receipt_status as enum ('uploaded', 'parsed', 'failed');
create type public.shopping_reason as enum ('favorite', 'runningOut', 'frequent', 'manual');

-- Fixed category list, shared by items, favourites and the shopping list.
create domain public.food_category as text
  default 'other'
  check (value in (
    'dairy', 'meat', 'fish', 'produce', 'bakery', 'frozen',
    'pantry', 'drinks', 'ready-meals', 'other'
  ));

-- ---------------------------------------------------------------------------
-- product_key: lower-cased, accent-stripped, whitespace-collapsed name.
-- Used to group purchase history ("Lapte Zuzu" == "lapte  zuzu").
-- ---------------------------------------------------------------------------
create or replace function public.make_product_key(name text)
returns text
language sql
stable
set search_path = ''
as $$
  select regexp_replace(lower(extensions.unaccent(btrim(name))), '\s+', ' ', 'g');
$$;

create or replace function public.set_product_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.product_key := public.make_product_key(new.name);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.receipts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  image_path    text,
  store         text,
  purchase_date date,
  status        public.receipt_status not null default 'uploaded',
  lines         jsonb,
  created_at    timestamptz not null default now()
);

create table public.items (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  receipt_id        uuid references public.receipts (id) on delete set null,
  name              text not null check (btrim(name) <> ''),
  raw_name          text,
  product_key       text not null,
  category          public.food_category not null,
  quantity          numeric not null default 1 check (quantity > 0),
  unit              text,
  expiry_date       date,
  expiry_source     public.expiry_source not null default 'manual',
  status            public.item_status not null default 'active',
  status_changed_at timestamptz,
  is_leftover       boolean not null default false,
  added_at          timestamptz not null default now()
);

create table public.favorites (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_key text not null,
  name        text not null check (btrim(name) <> ''),
  category    public.food_category not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, product_key)
);

create table public.shopping_list (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (btrim(name) <> ''),
  product_key text not null,
  category    public.food_category not null,
  reason      public.shopping_reason not null default 'manual',
  checked     boolean not null default false,
  created_at  timestamptz not null default now()
);

-- product_key is always derived from name, never trusted from the client.
create trigger items_product_key before insert or update of name on public.items
  for each row execute function public.set_product_key();
create trigger favorites_product_key before insert or update of name on public.favorites
  for each row execute function public.set_product_key();
create trigger shopping_list_product_key before insert or update of name on public.shopping_list
  for each row execute function public.set_product_key();

-- Keep status_changed_at in sync when an item is consumed / wasted / restored.
create or replace function public.touch_item_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger items_status_changed before update of status on public.items
  for each row execute function public.touch_item_status();

-- ---------------------------------------------------------------------------
-- Indexes for the common queries ("what expires soon", purchase history)
-- ---------------------------------------------------------------------------
create index items_user_status_expiry_idx on public.items (user_id, status, expiry_date);
create index items_user_product_idx on public.items (user_id, product_key, added_at);
create index items_receipt_idx on public.items (receipt_id);
create index receipts_user_idx on public.receipts (user_id, created_at desc);
create index shopping_list_user_idx on public.shopping_list (user_id, checked);

-- ---------------------------------------------------------------------------
-- Row-level security: owner only, for signed-in users (anonymous included)
-- ---------------------------------------------------------------------------
alter table public.receipts      enable row level security;
alter table public.items         enable row level security;
alter table public.favorites     enable row level security;
alter table public.shopping_list enable row level security;

create policy "owner can do everything" on public.receipts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owner can do everything" on public.items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owner can do everything" on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owner can do everything" on public.shopping_list
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A user may only attach their own receipt to an item.
create policy "receipt must belong to owner (insert)" on public.items
  as restrictive for insert to authenticated
  with check (
    receipt_id is null
    or exists (
      select 1 from public.receipts r
      where r.id = receipt_id and r.user_id = (select auth.uid())
    )
  );

create policy "receipt must belong to owner (update)" on public.items
  as restrictive for update to authenticated
  using (true)
  with check (
    receipt_id is null
    or exists (
      select 1 from public.receipts r
      where r.id = receipt_id and r.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Storage: private "receipts" bucket, files stored as <user id>/<file name>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "receipt photos: owner can read" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "receipt photos: owner can upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "receipt photos: owner can update" on storage.objects
  for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "receipt photos: owner can delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
