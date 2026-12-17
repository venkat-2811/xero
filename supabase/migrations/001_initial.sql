-- =====================================================================
--  Xero — database schema
--  Paste this whole file into Supabase → SQL Editor → Run.
--  Safe to run once on a fresh project.
-- =====================================================================

-- ---------- Shops ----------------------------------------------------
create table public.shops (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null unique references auth.users (id) on delete cascade,
  slug               text not null unique check (slug ~ '^[a-z0-9-]{3,48}$'),
  name               text not null check (char_length(name) between 2 and 80),
  owner_name         text not null,
  phone              text not null,
  upi_id             text,
  address            text not null,
  area               text,
  city               text not null default 'Hyderabad',
  lat                double precision,
  lng                double precision,
  hours              text,
  is_open            boolean not null default true,
  accepts_remote     boolean not null default true,
  accepts_counter    boolean not null default true,
  razorpay_account_id text,                 -- Razorpay Route linked account (acc_...), set by Xero admin
  payout_contact_id   text,                 -- RazorpayX contact for this shop (payouts mode)
  payout_fund_account_id text,              -- RazorpayX fund account = the shop's UPI ID
  payout_vpa          text,                 -- the UPI ID that fund account points to
  created_at         timestamptz not null default now()
);

-- ---------- Services & prices (owner editable) ------------------------
create table public.services (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  key         text,                         -- preset key; null for owner's custom services
  name        text not null check (char_length(name) between 2 and 80),
  category    text not null default 'other'
              check (category in ('print', 'lamination', 'binding', 'photo', 'scan', 'other')),
  unit        text not null default 'item'
              check (unit in ('side', 'item', 'page', 'copy')),
  price       numeric(10, 2) not null check (price >= 0),
  is_active   boolean not null default true,
  sort        int not null default 100,
  created_at  timestamptz not null default now(),
  unique (shop_id, key)
);
create index services_shop_idx on public.services (shop_id);

-- ---------- Orders ----------------------------------------------------
create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops (id) on delete cascade,
  access_token     text not null,             -- customer's secret to view their order
  status           text not null default 'draft'
                   check (status in ('draft', 'awaiting_payment', 'queued', 'printing', 'ready', 'completed', 'cancelled')),
  queue_date       date,
  queue_no         int,
  customer_name    text,
  customer_phone   text,
  source           text not null default 'walkin' check (source in ('walkin', 'remote')),
  payment_method   text not null default 'online' check (payment_method in ('online', 'upi', 'counter')),
  payment_status   text not null default 'pending'
                   check (payment_status in ('pending', 'claimed', 'paid', 'refunded')),
  total            numeric(10, 2) not null default 0,   -- what the customer pays
  commission       numeric(10, 2) not null default 0,   -- Xero's cut (auto-deducted online; owed by shop otherwise)
  shop_amount      numeric(10, 2) not null default 0,   -- what the shop receives
  razorpay_order_id   text unique,
  razorpay_payment_id text,
  paid_at          timestamptz,
  refunded_at      timestamptz,
  payout_id        text,                                -- RazorpayX payout to the shop (payouts mode)
  payout_status    text check (payout_status in ('pending', 'queued', 'processing', 'processed', 'reversed', 'failed', 'rejected', 'cancelled')),
  payout_at        timestamptz,
  note             text,
  created_at       timestamptz not null default now(),
  submitted_at     timestamptz,
  printed_at       timestamptz,
  ready_at         timestamptz,
  completed_at     timestamptz,
  files_deleted_at timestamptz,
  unique (shop_id, queue_date, queue_no)
);
create index orders_shop_status_idx on public.orders (shop_id, status, created_at);
create index orders_cleanup_idx on public.orders (files_deleted_at, created_at);
create index orders_paid_idx on public.orders (shop_id, paid_at);

create table public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  position      int not null default 0,
  kind          text not null check (kind in ('file', 'service')),
  -- file items
  file_path     text,
  file_name     text,
  source_kind   text check (source_kind in ('upload', 'photo', 'text', 'web', 'idcard')),
  page_count    int,
  page_range    text,
  printed_pages int,
  color         boolean not null default false,
  duplex        boolean not null default false,
  paper         text not null default 'A4' check (paper in ('A4', 'A3')),
  copies        int not null default 1 check (copies between 1 and 500),
  -- service items
  service_id    uuid references public.services (id) on delete set null,
  service_name  text,
  qty           int not null default 1 check (qty between 1 and 500),
  unit_price    numeric(10, 2) not null default 0,
  amount        numeric(10, 2) not null default 0,
  created_at    timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);

-- ---------- Helpers ---------------------------------------------------
create or replace function public.is_shop_owner(p_shop uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.shops s where s.id = p_shop and s.owner_id = auth.uid());
$$;

-- Default services + prices for every new shop (owner can edit all of them)
create or replace function public.seed_default_services()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.services (shop_id, key, name, category, unit, price, sort) values
    (new.id, 'print_bw',           'B/W print · A4',                    'print',      'side',  2,  1),
    (new.id, 'print_bw_duplex',    'B/W print · A4 double-sided',       'print',      'side',  1.5,2),
    (new.id, 'print_color',        'Colour print · A4',                 'print',      'side', 10,  3),
    (new.id, 'print_color_duplex', 'Colour print · A4 double-sided',    'print',      'side',  8,  4),
    (new.id, 'print_bw_a3',        'B/W print · A3',                    'print',      'side',  5,  5),
    (new.id, 'print_color_a3',     'Colour print · A3',                 'print',      'side', 25,  6),
    (new.id, 'lam_id',             'Lamination · Aadhaar / PAN / ID',   'lamination', 'item', 20, 10),
    (new.id, 'lam_a4',             'Lamination · A4',                   'lamination', 'item', 40, 11),
    (new.id, 'spiral',             'Spiral binding',                    'binding',    'item', 40, 20),
    (new.id, 'scan',               'Scanning (sent to WhatsApp/email)', 'scan',       'page',  5, 30),
    (new.id, 'passport',           'Passport size photos · 8 pcs',      'photo',      'item', 60, 40),
    (new.id, 'photo_4x6',          'Photo print · 4×6',                 'photo',      'item', 20, 41),
    (new.id, 'typing',             'Typing (per page)',                 'other',      'page', 30, 50),
    (new.id, 'form_fill',          'Online form filling',               'other',      'item', 50, 51);
  return new;
end;
$$;

create trigger shops_seed_services
after insert on public.shops
for each row execute function public.seed_default_services();

-- Puts an order into today's queue (India time). Safe to call twice. Server-only.
create or replace function public.assign_queue_number(p_order uuid)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_shop   uuid;
  v_status text;
  v_no     int;
  v_date   date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select o.shop_id, o.status, o.queue_no into v_shop, v_status, v_no
    from public.orders o where o.id = p_order for update;
  if v_shop is null then
    raise exception 'order not found';
  end if;
  if v_no is not null then
    return v_no;                       -- already in the queue
  end if;
  if v_status not in ('draft', 'awaiting_payment') then
    raise exception 'order cannot be queued from status %', v_status;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_shop::text));
  select coalesce(max(o.queue_no), 0) + 1 into v_no
    from public.orders o where o.shop_id = v_shop and o.queue_date = v_date;
  update public.orders o
     set queue_no = v_no, queue_date = v_date, status = 'queued', submitted_at = now()
   where o.id = p_order;
  return v_no;
end;
$$;

revoke all on function public.assign_queue_number(uuid) from public, anon, authenticated;
revoke all on function public.seed_default_services() from public, anon, authenticated;
revoke all on function public.is_shop_owner(uuid) from public, anon;
grant execute on function public.is_shop_owner(uuid) to authenticated;   -- used by the RLS policies below

-- ---------- Row Level Security ----------------------------------------
-- Customers never touch tables directly: the app's server does that.
-- Shop owners (logged in) can only see and change their own shop.
alter table public.shops       enable row level security;
alter table public.services    enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- Supabase grants everything to anon/authenticated by default; start from nothing and grant only what's needed.
revoke all on public.shops, public.services, public.orders, public.order_items from anon, authenticated;

grant select, insert on public.shops to authenticated;
-- owners can edit their profile, but not the payout account (only Xero admin sets that)
grant update (name, owner_name, phone, upi_id, address, area, city, lat, lng, hours,
              is_open, accepts_remote, accepts_counter) on public.shops to authenticated;
grant select, insert, update, delete on public.services to authenticated;
grant select on public.orders to authenticated;
-- owners move orders along the queue and confirm cash/UPI payments; money columns stay server-only
grant update (status, payment_status, paid_at, printed_at, ready_at, completed_at, files_deleted_at)
  on public.orders to authenticated;
grant select on public.order_items to authenticated;

create policy "owner reads own shop"   on public.shops for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates own shop" on public.shops for insert to authenticated
  with check (owner_id = (select auth.uid()) and razorpay_account_id is null);
create policy "owner updates own shop" on public.shops for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "owner manages services" on public.services for all to authenticated
  using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));

create policy "owner reads orders"   on public.orders for select to authenticated
  using (public.is_shop_owner(shop_id) and status not in ('draft', 'awaiting_payment'));
create policy "owner updates orders" on public.orders for update to authenticated
  using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));

create policy "owner reads order items" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and public.is_shop_owner(o.shop_id)));

-- Live queue on the owner dashboard
alter publication supabase_realtime add table public.orders;

-- ---------- File storage (private, auto-deleted) -----------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jobs', 'jobs', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;

-- Files live at jobs/<shop_id>/<order_id>/<item>.pdf
create policy "owner reads shop files" on storage.objects for select to authenticated
  using (bucket_id = 'jobs' and public.is_shop_owner(((storage.foldername(name))[1])::uuid));
create policy "owner deletes shop files" on storage.objects for delete to authenticated
  using (bucket_id = 'jobs' and public.is_shop_owner(((storage.foldername(name))[1])::uuid));
