-- =====================================================================
--  Xero — "I'll choose after the trial", customer taps COLLECTED, lighter live updates
-- =====================================================================

-- 'later' = the owner decides during or after the free week. Such a shop has no plan_periods row yet,
-- so it is never billed until it picks a plan.
alter table public.shops drop constraint shops_initial_plan_check;
alter table public.shops add constraint shops_initial_plan_check check (initial_plan in ('commission', 'monthly', 'later'));

create or replace function public.seed_plan_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.initial_plan <> 'later' then
    insert into public.plan_periods (shop_id, plan, starts_on)
    values (new.id, new.initial_plan, (now() at time zone 'Asia/Kolkata')::date);
  end if;
  return new;
end;
$$;

-- No new orders when: a bill is overdue, or the free week is over and no plan was chosen.
create or replace function public.shop_is_paused(p_shop uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.invoices i
                  where i.shop_id = p_shop and i.status = 'open' and i.due_at < now())
      or exists (select 1 from public.shops s
                  where s.id = p_shop
                    and s.billing_starts_on <= (now() at time zone 'Asia/Kolkata')::date
                    and not exists (select 1 from public.plan_periods p where p.shop_id = s.id));
$$;
revoke all on function public.shop_is_paused(uuid) from public, anon, authenticated;
grant execute on function public.shop_is_paused(uuid) to service_role;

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
    'paused', public.shop_is_paused(s.id))
  from public.shops s where s.slug = p_slug;
$$;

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
           'paused', public.shop_is_paused(f.id),
           'bw',    (select v.price from public.services v where v.shop_id = f.id and v.key = 'print_bw' and v.is_active),
           'color', (select v.price from public.services v where v.shop_id = f.id and v.key = 'print_color' and v.is_active),
           'in_queue', (select count(*) from public.orders o
                         where o.shop_id = f.id and o.queue_date = (now() at time zone 'Asia/Kolkata')::date
                           and o.status in ('queued', 'printing'))
         ) order by f.is_open desc, f.km nulls last, f.name), '[]'::jsonb)
  from found f;
$$;

-- Only the parts of an order that change while the customer waits (a few hundred bytes instead of the whole order).
create or replace function public.order_pulse(p_id uuid, p_token text)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'order', jsonb_build_object('status', o.status, 'payment_status', o.payment_status, 'files_deleted_at', o.files_deleted_at),
    'ahead', q.ahead, 'aheadPrinting', q.printing)
  from public.orders o
  cross join lateral (
    select count(*) as ahead, count(*) filter (where a.status = 'printing') as printing
      from public.orders a
     where o.status in ('queued', 'printing')
       and a.shop_id = o.shop_id and a.queue_date = o.queue_date and a.queue_no < o.queue_no
       and a.status in ('queued', 'printing')
  ) q
  where o.id = p_id and o.access_token = p_token and o.status <> 'draft';
$$;
revoke all on function public.order_pulse(uuid, text) from public, anon, authenticated;
grant execute on function public.order_pulse(uuid, text) to service_role;

-- Files of ready orders are deleted after a while even if the customer forgets to tap COLLECTED
create index if not exists orders_ready_files_idx on public.orders (ready_at) where status = 'ready' and files_deleted_at is null;

-- Lets the cleanup be started from outside without a secret: it can run at most once per interval,
-- and only ever deletes what is already due.
create table public.job_runs (
  name     text primary key,
  last_run timestamptz not null
);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from anon, authenticated;

create or replace function public.claim_run(p_name text, p_seconds int)
returns boolean
language sql set search_path = ''
as $$
  with won as (
    insert into public.job_runs as j (name, last_run) values (p_name, now())
    on conflict (name) do update set last_run = now()
      where j.last_run < now() - make_interval(secs => p_seconds)
    returning 1)
  select exists (select 1 from won);
$$;
revoke all on function public.claim_run(text, int) from public, anon, authenticated;
grant execute on function public.claim_run(text, int) to service_role;
