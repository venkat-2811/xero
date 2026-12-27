-- =====================================================================
--  Xero — speed: indexes, cheaper security rules, and one-call lookups
-- =====================================================================

-- ---------- Indexes for what we search and sort by ---------------------
create index if not exists orders_status_created_idx on public.orders (status, created_at);   -- nightly cleanup
create index if not exists orders_submitted_idx      on public.orders (submitted_at desc);    -- admin: latest orders
create index if not exists orders_billed_at_idx      on public.orders (billable_at) where billable_at is not null; -- weekly bills
create index if not exists order_items_service_idx   on public.order_items (service_id);
create index if not exists invoices_status_due_idx   on public.invoices (status, due_at);
create index if not exists invoices_rolled_into_idx  on public.invoices (rolled_into);

-- "Search shop name or area": matches in the middle of words need a trigram index
create extension if not exists pg_trgm with schema extensions;
create index if not exists shops_search_idx on public.shops
  using gin (name extensions.gin_trgm_ops, area extensions.gin_trgm_ops, address extensions.gin_trgm_ops, city extensions.gin_trgm_ops);

-- ---------- Security rules: look the owner's shop up once, not once per row ----
-- Same access as before. An owner has exactly one shop (shops.owner_id is unique).
alter policy "owner manages services" on public.services
  using      (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())))
  with check (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())));

alter policy "owner reads orders" on public.orders
  using (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid()))
         and status not in ('draft', 'awaiting_payment'));

alter policy "owner updates orders" on public.orders
  using      (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())))
  with check (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())));

alter policy "owner reads order items" on public.order_items
  using (exists (select 1 from public.orders o
                 where o.id = order_id
                   and o.shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid()))));

alter policy "owner reads plan periods" on public.plan_periods
  using (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())));

alter policy "owner reads invoices" on public.invoices
  using (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())));

-- ---------- One-call lookups (server only) ------------------------------

-- The parts of a shop's page that must never be stale.
create or replace function public.shop_live(p_slug text)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'is_open', s.is_open,
    'in_queue', (select count(*) from public.orders o
                  where o.shop_id = s.id
                    and o.queue_date = (now() at time zone 'Asia/Kolkata')::date
                    and o.status in ('queued', 'printing')),
    'paused', exists (select 1 from public.invoices i
                       where i.shop_id = s.id and i.status = 'open' and i.due_at < now()))
  from public.shops s where s.slug = p_slug;
$$;

-- Everything the customer's live order page shows. Null unless the secret token matches.
create or replace function public.order_view(p_id uuid, p_token text)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'order', to_jsonb(o) - array['access_token', 'razorpay_order_id', 'commission', 'shop_amount'],
    'shop', (select jsonb_build_object(
                'id', s.id, 'slug', s.slug, 'name', s.name, 'owner_name', s.owner_name, 'phone', s.phone,
                'upi_id', s.upi_id, 'address', s.address, 'area', s.area, 'city', s.city, 'lat', s.lat, 'lng', s.lng,
                'hours', s.hours, 'is_open', s.is_open, 'accepts_remote', s.accepts_remote, 'accepts_counter', s.accepts_counter)
               from public.shops s where s.id = o.shop_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                'id', i.id, 'kind', i.kind, 'file_name', i.file_name, 'source_kind', i.source_kind, 'page_count', i.page_count,
                'page_range', i.page_range, 'printed_pages', i.printed_pages, 'detail', i.detail, 'color', i.color,
                'duplex', i.duplex, 'paper', i.paper, 'copies', i.copies, 'service_name', i.service_name, 'qty', i.qty,
                'unit_price', i.unit_price, 'amount', i.amount) order by i.position)
               from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'ahead', coalesce(q.ahead, 0),
    'aheadPrinting', coalesce(q.printing, 0))
  from public.orders o
  left join lateral (
    select count(*) as ahead, count(*) filter (where a.status = 'printing') as printing
      from public.orders a
     where o.status in ('queued', 'printing')
       and a.shop_id = o.shop_id and a.queue_date = o.queue_date and a.queue_no < o.queue_no
       and a.status in ('queued', 'printing')
  ) q on true
  where o.id = p_id and o.access_token = p_token and o.status <> 'draft';
$$;

-- "Shops near you": search, distance, prices, queue and paused state together.
create or replace function public.nearby_shops(p_q text, p_lat double precision, p_lng double precision, p_limit int default 50)
returns jsonb
language sql stable set search_path = ''
as $$
  with found as (
    select s.*,
           case when p_lat is not null and p_lng is not null and s.lat is not null and s.lng is not null then
             2 * 6371 * asin(least(1, sqrt(power(sin(radians(s.lat - p_lat) / 2), 2)
               + cos(radians(p_lat)) * cos(radians(s.lat)) * power(sin(radians(s.lng - p_lng) / 2), 2))))
           end as km
      from public.shops s
     where coalesce(p_q, '') = ''
        or s.name ilike '%' || p_q || '%' or s.area ilike '%' || p_q || '%'
        or s.address ilike '%' || p_q || '%' or s.city ilike '%' || p_q || '%'
     order by s.is_open desc, km nulls last, s.name
     limit least(greatest(p_limit, 1), 100)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'slug', f.slug, 'name', f.name, 'area', f.area, 'address', f.address, 'city', f.city,
           'lat', f.lat, 'lng', f.lng, 'is_open', f.is_open, 'accepts_remote', f.accepts_remote, 'hours', f.hours,
           'distance_km', f.km, 'upi_id', f.upi_id, 'razorpay_account_id', f.razorpay_account_id,
           'paused', exists (select 1 from public.invoices i where i.shop_id = f.id and i.status = 'open' and i.due_at < now()),
           'bw',    (select v.price from public.services v where v.shop_id = f.id and v.key = 'print_bw' and v.is_active),
           'color', (select v.price from public.services v where v.shop_id = f.id and v.key = 'print_color' and v.is_active),
           'in_queue', (select count(*) from public.orders o
                         where o.shop_id = f.id and o.queue_date = (now() at time zone 'Asia/Kolkata')::date
                           and o.status in ('queued', 'printing'))
         ) order by f.is_open desc, f.km nulls last, f.name), '[]'::jsonb)
  from found f;
$$;

-- Admin numbers, added up inside the database instead of downloading every order.
create or replace function public.admin_numbers(p_week timestamptz, p_shop uuid default null)
returns jsonb
language sql stable set search_path = ''
as $$
  with o as (
    select o.*, (o.billable_at is not null and o.payment_status <> 'refunded') as printed,
           case when o.billable_at is null then 0 else
             coalesce((select sum(i.printed_pages * i.copies) from public.order_items i where i.order_id = o.id and i.kind = 'file'), 0)
           end as pages
      from public.orders o
     where o.status not in ('draft', 'awaiting_payment') and (p_shop is null or o.shop_id = p_shop)
  ),
  per_shop as (
    select shop_id,
           count(*) as orders,
           count(*) filter (where printed) as printed_orders,
           coalesce(sum(pages) filter (where printed), 0) as pages,
           coalesce(sum(total) filter (where printed), 0) as order_value,
           count(*) filter (where status in ('queued', 'printing', 'ready')) as active_now,
           count(*) filter (where status = 'cancelled') as cancelled,
           coalesce(sum(commission) filter (where printed and billable_at >= p_week and payment_method <> 'online'), 0) as week_fee,
           count(*) filter (where billable_at is not null and payment_method = 'counter') as cash_orders,
           count(*) filter (where billable_at is not null and payment_method = 'online') as online_orders,
           max(submitted_at) as last_order_at
      from o group by shop_id
  ),
  days as (
    select (submitted_at at time zone 'Asia/Kolkata')::date as day,
           count(*) as orders,
           coalesce(sum(total) filter (where billable_at is not null), 0) as value,
           coalesce(sum(pages), 0) as pages
      from o where submitted_at >= now() - interval '32 days' group by 1
  )
  select jsonb_build_object(
    'shops', coalesce((select jsonb_agg(to_jsonb(p)) from per_shop p), '[]'::jsonb),
    'days',  coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from days d), '[]'::jsonb),
    'priced', coalesce((select jsonb_agg(distinct v.shop_id) from public.services v where v.category = 'print' and v.is_active), '[]'::jsonb),
    'orders_1',  (select count(*) from o where submitted_at >= now() - interval '1 day'),
    'orders_7',  (select count(*) from o where submitted_at >= now() - interval '7 days'),
    'orders_30', (select count(*) from o where submitted_at >= now() - interval '30 days'),
    'pages_1',   (select coalesce(sum(pages), 0) from o where printed and billable_at >= now() - interval '1 day'),
    'pages_30',  (select coalesce(sum(pages), 0) from o where printed and billable_at >= now() - interval '30 days'),
    'value_1',   (select coalesce(sum(total), 0) from o where printed and billable_at >= now() - interval '1 day'),
    'value_30',  (select coalesce(sum(total), 0) from o where printed and billable_at >= now() - interval '30 days'));
$$;

revoke all on function public.shop_live(text) from public, anon, authenticated;
revoke all on function public.order_view(uuid, text) from public, anon, authenticated;
revoke all on function public.nearby_shops(text, double precision, double precision, int) from public, anon, authenticated;
revoke all on function public.admin_numbers(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.shop_live(text) to service_role;
grant execute on function public.order_view(uuid, text) to service_role;
grant execute on function public.nearby_shops(text, double precision, double precision, int) to service_role;
grant execute on function public.admin_numbers(timestamptz, uuid) to service_role;
