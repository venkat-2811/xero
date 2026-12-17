-- =====================================================================
--  Xero — shop billing (5% per order weekly, or ₹399/month)
-- =====================================================================

-- Plan the shop picked when signing up (the live plan comes from plan_periods)
alter table public.shops
  add column initial_plan text not null default 'commission' check (initial_plan in ('commission', 'monthly'));

-- Which plan a shop is on from which day. Switching adds a row starting the 1st of next month.
create table public.plan_periods (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops (id) on delete cascade,
  plan       text not null check (plan in ('commission', 'monthly')),
  starts_on  date not null,
  created_at timestamptz not null default now(),
  unique (shop_id, starts_on)
);
create index plan_periods_shop_idx on public.plan_periods (shop_id, starts_on);

create or replace function public.seed_plan_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.plan_periods (shop_id, plan, starts_on)
  values (new.id, new.initial_plan, (now() at time zone 'Asia/Kolkata')::date);
  return new;
end;
$$;
revoke all on function public.seed_plan_period() from public, anon, authenticated;

create trigger shops_seed_plan
after insert on public.shops
for each row execute function public.seed_plan_period();

insert into public.plan_periods (shop_id, plan, starts_on)
select id, initial_plan, (created_at at time zone 'Asia/Kolkata')::date from public.shops
on conflict do nothing;

-- When an order becomes billable: the first time it's printed / marked ready / handed over.
-- Set by the database itself and never cleared, so cancelling after printing doesn't remove the fee.
alter table public.orders add column billable_at timestamptz;
create index orders_billable_idx on public.orders (shop_id, billable_at);

create or replace function public.orders_guard()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- billable_at can only be set once, and only by this trigger
  if old.billable_at is not null then
    new.billable_at := old.billable_at;
  elsif new.status in ('printing', 'ready', 'completed') then
    new.billable_at := now();
  else
    new.billable_at := null;
  end if;

  -- shop owners may confirm a payment, but never mark one refunded or un-paid
  if coalesce(auth.role(), '') = 'authenticated'
     and new.payment_status is distinct from old.payment_status
     and new.payment_status <> 'paid' then
    raise exception 'not allowed to change payment status to %', new.payment_status;
  end if;
  return new;
end;
$$;

create trigger orders_guard
before update on public.orders
for each row execute function public.orders_guard();

-- Bills
create table public.invoices (
  id                  uuid primary key default gen_random_uuid(),
  shop_id             uuid not null references public.shops (id) on delete cascade,
  plan                text not null check (plan in ('commission', 'monthly')),
  period_start        date not null,
  period_end          date not null,
  orders_count        int not null default 0,
  order_value         numeric(12, 2) not null default 0,  -- value of orders the fee is based on
  fee                 numeric(10, 2) not null default 0,  -- this period's fee
  carried_in          numeric(10, 2) not null default 0,  -- small amounts carried from earlier bills
  amount              numeric(10, 2) not null default 0,  -- fee + carried_in
  status              text not null default 'open' check (status in ('open', 'paid', 'carried', 'waived')),
  rolled_into         uuid references public.invoices (id) on delete set null,
  due_at              timestamptz,
  razorpay_link_id    text,
  razorpay_link_url   text,
  razorpay_payment_id text,
  paid_at             timestamptz,
  note                text,
  created_at          timestamptz not null default now(),
  unique (shop_id, plan, period_start)
);
create index invoices_shop_idx on public.invoices (shop_id, status);

-- A shop with an unpaid bill past its due date can't take new orders.
create or replace function public.shop_is_paused(p_shop uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.invoices i
    where i.shop_id = p_shop and i.status = 'open' and i.due_at < now()
  );
$$;
revoke all on function public.shop_is_paused(uuid) from public, anon, authenticated;  -- server-only

alter table public.plan_periods enable row level security;
alter table public.invoices     enable row level security;
revoke all on public.plan_periods, public.invoices from anon, authenticated;
grant select on public.plan_periods, public.invoices to authenticated;
grant insert (initial_plan) on public.shops to authenticated;

create policy "owner reads plan periods" on public.plan_periods for select to authenticated
  using (public.is_shop_owner(shop_id));
create policy "owner reads invoices" on public.invoices for select to authenticated
  using (public.is_shop_owner(shop_id));

alter publication supabase_realtime add table public.invoices;
