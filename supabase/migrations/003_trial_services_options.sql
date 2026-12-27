-- =====================================================================
--  Xero — 7-day free plan, bigger service list, legal paper, item details
-- =====================================================================

-- Every shop is free for 7 days. From billing_starts_on (India date) its chosen plan applies.
-- Only the server can change this column.
alter table public.shops
  add column billing_starts_on date not null default ((now() at time zone 'Asia/Kolkata')::date + 7);

-- Owners could insert any column before. Allow only the ones the sign-up form fills in,
-- so nobody can give themselves a longer free plan.
revoke insert on public.shops from authenticated;
grant insert (owner_id, slug, name, owner_name, phone, upi_id, address, area, city, lat, lng, hours,
              accepts_remote, accepts_counter, initial_plan) on public.shops to authenticated;

-- What a service is for, e.g. "for Report.pdf" or "all files together, in this order"
alter table public.order_items add column detail text;

-- Legal paper
alter table public.order_items drop constraint order_items_paper_check;
alter table public.order_items add constraint order_items_paper_check check (paper in ('A4', 'A3', 'Legal'));

-- Suggested services and prices for every new shop. The last column says whether it starts switched on;
-- the rest wait in the owner's Prices page as one-tap suggestions.
create or replace function public.seed_default_services()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.services (shop_id, key, name, category, unit, price, sort, is_active) values
    (new.id, 'print_bw',             'B/W print · A4',                       'print',      'side',   2,   1, true),
    (new.id, 'print_bw_duplex',      'B/W print · A4 double-sided',          'print',      'side',   1.5, 2, true),
    (new.id, 'print_color',          'Colour print · A4',                    'print',      'side',  10,   3, true),
    (new.id, 'print_color_duplex',   'Colour print · A4 double-sided',       'print',      'side',   8,   4, true),
    (new.id, 'print_bw_a3',          'B/W print · A3',                       'print',      'side',   5,   5, true),
    (new.id, 'print_color_a3',       'Colour print · A3',                    'print',      'side',  25,   6, true),
    (new.id, 'print_bw_legal',       'B/W print · Legal',                    'print',      'side',   3,   7, false),
    (new.id, 'print_color_legal',    'Colour print · Legal',                 'print',      'side',  15,   8, false),
    (new.id, 'lam_id',               'Lamination · Aadhaar / PAN / ID',      'lamination', 'item',  20,  10, true),
    (new.id, 'lam_a4',               'Lamination · A4',                      'lamination', 'item',  40,  11, true),
    (new.id, 'lam_a3',               'Lamination · A3',                      'lamination', 'item',  80,  12, false),
    (new.id, 'lam_certificate',      'Lamination · certificate (thick)',     'lamination', 'item',  60,  13, false),
    (new.id, 'staple',               'Stapling',                             'binding',    'copy',   0,  20, true),
    (new.id, 'spiral',               'Spiral binding',                       'binding',    'copy',  40,  21, true),
    (new.id, 'spiral_thick',         'Spiral binding · over 100 sheets',     'binding',    'copy',  70,  22, false),
    (new.id, 'thermal',              'Thermal binding',                      'binding',    'copy',  60,  23, false),
    (new.id, 'soft_bind',            'Soft binding',                         'binding',    'copy', 100,  24, false),
    (new.id, 'hard_bind',            'Hard binding · project book',          'binding',    'copy', 250,  25, false),
    (new.id, 'comb_bind',            'Comb binding',                         'binding',    'copy',  50,  26, false),
    (new.id, 'wiro_bind',            'Wiro binding',                         'binding',    'copy',  80,  27, false),
    (new.id, 'file_cover',           'Stick file / folder cover',            'binding',    'copy',  15,  28, false),
    (new.id, 'punch',                'Hole punching',                        'binding',    'copy',   0,  29, false),
    (new.id, 'scan',                 'Scanning (sent to WhatsApp/email)',    'scan',       'page',   5,  30, true),
    (new.id, 'photocopy',            'Photocopy of a paper you bring',       'scan',       'page',   2,  31, false),
    (new.id, 'passport',             'Passport size photos · 8 pcs',         'photo',      'item',  60,  40, true),
    (new.id, 'stamp_photo',          'Stamp size photos · 16 pcs',           'photo',      'item',  60,  41, false),
    (new.id, 'photo_4x6',            'Photo print · 4×6',                    'photo',      'item',  20,  42, true),
    (new.id, 'photo_5x7',            'Photo print · 5×7',                    'photo',      'item',  40,  43, false),
    (new.id, 'photo_a4',             'Photo print · A4 glossy',              'photo',      'item',  60,  44, false),
    (new.id, 'pvc_card',             'PVC card (Aadhaar / PAN / ID)',        'other',      'item',  80,  50, false),
    (new.id, 'typing',               'Typing (per page)',                    'other',      'page',  30,  51, true),
    (new.id, 'form_fill',            'Online form filling',                  'other',      'item',  50,  52, true),
    (new.id, 'resume',               'Resume making',                        'other',      'item', 100,  53, false),
    (new.id, 'bond_paper',           'Bond paper (extra per page)',          'other',      'page',   3,  54, false),
    (new.id, 'sticker',              'Sticker sheet · A4',                   'other',      'item',  30,  55, false),
    (new.id, 'envelope',             'Envelope',                             'other',      'item',   5,  56, false),
    (new.id, 'visiting_cards',       'Visiting cards · 100 pcs',             'other',      'item', 250,  57, false),
    (new.id, 'rubber_stamp',         'Rubber stamp',                         'other',      'item', 250,  58, false);
  return new;
end;
$$;
