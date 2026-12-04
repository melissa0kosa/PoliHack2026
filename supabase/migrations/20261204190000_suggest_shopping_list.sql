-- Shopping list suggestions (issue #11). Called from the app with
--   supabase.rpc('suggest_shopping_list')
--
-- Rules (design doc, "Function contracts"):
--   * favourites not currently active in the fridge             -> reason 'favorite'
--   * bought on >= 2 different days and predicted to run out
--     (last purchase + average interval) within 3 days          -> reason 'runningOut'
--   * wasted >= 50% of the times it was finished                -> hint 'buy less'
-- Products are grouped by product_key; leftovers are ignored (they are cooked, not bought);
-- several units on one receipt count as one purchase; products already on the shopping list
-- (not checked off) are not suggested again.
--
-- Written in PL/pgSQL so it does not depend on the order of the schema migration (#3):
-- table references are only resolved when the function runs.
-- p_today exists for tests and the demo; the app calls it without arguments.

create or replace function public.suggest_shopping_list(p_today date default current_date)
returns table (name text, product_key text, category text, reason text, hint text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with purchases as (
    select i.product_key as key,
           i.name::text as item_name,
           i.category::text as item_category,
           i.status::text as item_status,
           coalesce(r.purchase_date::timestamptz, i.added_at) as bought_at
    from public.items i
    left join public.receipts r on r.id = i.receipt_id
    where i.user_id = auth.uid()
      and not coalesce(i.is_leftover, false)
      and coalesce(i.product_key, '') <> ''
  ),
  latest as (
    -- most recent spelling and category of each product
    select distinct on (p.key) p.key, p.item_name, p.item_category
    from purchases p
    order by p.key, p.bought_at desc
  ),
  cadence as (
    select d.key,
           count(*) as n,
           min(d.day) as first_day,
           max(d.day) as last_day
    from (select distinct p.key, p.bought_at::date as day from purchases p) d
    group by d.key
    having count(*) >= 2
  ),
  running as (
    -- days from p_today until the predicted run-out (negative = overdue)
    select c.key,
           (c.last_day - p_today) + (c.last_day - c.first_day)::numeric / (c.n - 1) as runs_out_in
    from cadence c
  ),
  waste as (
    select p.key,
           count(*) filter (where p.item_status = 'wasted') as wasted,
           count(*) filter (where p.item_status in ('consumed', 'wasted')) as finished
    from purchases p
    group by p.key
  ),
  in_fridge as (
    select distinct i.product_key as key
    from public.items i
    where i.user_id = auth.uid()
      and i.status::text = 'active'
      and not coalesce(i.is_leftover, false)
  ),
  on_list as (
    select distinct s.product_key as key
    from public.shopping_list s
    where s.user_id = auth.uid()
      and not coalesce(s.checked, false)
  ),
  suggestions as (
    select l.key, l.item_name, l.item_category, 'runningOut'::text as why, 0 as grp, r.runs_out_in as sort_key
    from running r
    join latest l on l.key = r.key
    where r.runs_out_in <= 3
      and r.key not in (select o.key from on_list o where o.key is not null)
    union all
    select f.product_key, f.name::text, f.category::text, 'favorite'::text, 1, null::numeric
    from public.favorites f
    where f.user_id = auth.uid()
      and f.product_key not in (select x.key from in_fridge x where x.key is not null)
      and f.product_key not in (select o.key from on_list o where o.key is not null)
      and f.product_key not in (select r.key from running r where r.runs_out_in <= 3)
  )
  select s.item_name,
         s.key,
         s.item_category,
         s.why,
         case when w.finished > 0 and w.wasted * 2 >= w.finished then 'buy less' end
  from suggestions s
  left join waste w on w.key = s.key
  order by s.grp, s.sort_key, s.item_name;
end;
$$;

revoke execute on function public.suggest_shopping_list(date) from public, anon;
grant execute on function public.suggest_shopping_list(date) to authenticated;
