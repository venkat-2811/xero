-- =====================================================================
--  Xero — monthly plan by Razorpay autopay (one Razorpay subscription per shop)
-- =====================================================================
create table public.subscriptions (
  id          text primary key,                       -- Razorpay's sub_...
  shop_id     uuid not null references public.shops (id) on delete cascade,
  status      text not null default 'created',
  starts_on   date not null,                          -- first charge (India date)
  next_charge timestamptz,
  paid_count  int not null default 0,
  ending      boolean not null default false,         -- turned off: runs until the end of the paid month
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index subscriptions_shop_idx on public.subscriptions (shop_id, created_at desc);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
create policy "owner reads own autopay" on public.subscriptions for select to authenticated
  using (shop_id = (select s.id from public.shops s where s.owner_id = (select auth.uid())));

-- Every autopay charge is kept as a paid bill. Days it covers are never billed again.
alter table public.invoices add column razorpay_subscription_id text;
create unique index invoices_autopay_payment_idx on public.invoices (razorpay_payment_id) where razorpay_subscription_id is not null;
