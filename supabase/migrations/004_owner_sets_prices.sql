-- New shops start with the list of services but no prices and nothing switched on.
-- The owner switches on what they offer and types their own price.
create or replace function public.seed_default_services()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.services (shop_id, key, name, category, unit, sort, price, is_active)
  select new.id, v.key, v.name, v.category, v.unit, v.sort, 0, false
  from (values
    ('print_bw',           'B/W print · A4',                    'print',      'side',  1),
    ('print_bw_duplex',    'B/W print · A4 double-sided',       'print',      'side',  2),
    ('print_color',        'Colour print · A4',                 'print',      'side',  3),
    ('print_color_duplex', 'Colour print · A4 double-sided',    'print',      'side',  4),
    ('print_bw_a3',        'B/W print · A3',                    'print',      'side',  5),
    ('print_color_a3',     'Colour print · A3',                 'print',      'side',  6),
    ('print_bw_legal',     'B/W print · Legal',                 'print',      'side',  7),
    ('print_color_legal',  'Colour print · Legal',              'print',      'side',  8),
    ('lam_id',             'Lamination · Aadhaar / PAN / ID',   'lamination', 'item', 10),
    ('lam_a4',             'Lamination · A4',                   'lamination', 'item', 11),
    ('lam_a3',             'Lamination · A3',                   'lamination', 'item', 12),
    ('lam_certificate',    'Lamination · certificate (thick)',  'lamination', 'item', 13),
    ('staple',             'Stapling',                          'binding',    'copy', 20),
    ('spiral',             'Spiral binding',                    'binding',    'copy', 21),
    ('spiral_thick',       'Spiral binding · over 100 sheets',  'binding',    'copy', 22),
    ('thermal',            'Thermal binding',                   'binding',    'copy', 23),
    ('soft_bind',          'Soft binding',                      'binding',    'copy', 24),
    ('hard_bind',          'Hard binding · project book',       'binding',    'copy', 25),
    ('comb_bind',          'Comb binding',                      'binding',    'copy', 26),
    ('wiro_bind',          'Wiro binding',                      'binding',    'copy', 27),
    ('file_cover',         'Stick file / folder cover',         'binding',    'copy', 28),
    ('punch',              'Hole punching',                     'binding',    'copy', 29),
    ('scan',               'Scanning (sent to WhatsApp/email)', 'scan',       'page', 30),
    ('photocopy',          'Photocopy of a paper you bring',    'scan',       'page', 31),
    ('passport',           'Passport size photos · 8 pcs',      'photo',      'item', 40),
    ('stamp_photo',        'Stamp size photos · 16 pcs',        'photo',      'item', 41),
    ('photo_4x6',          'Photo print · 4×6',                 'photo',      'item', 42),
    ('photo_5x7',          'Photo print · 5×7',                 'photo',      'item', 43),
    ('photo_a4',           'Photo print · A4 glossy',           'photo',      'item', 44),
    ('pvc_card',           'PVC card (Aadhaar / PAN / ID)',     'other',      'item', 50),
    ('typing',             'Typing (per page)',                 'other',      'page', 51),
    ('form_fill',          'Online form filling',               'other',      'item', 52),
    ('resume',             'Resume making',                     'other',      'item', 53),
    ('bond_paper',         'Bond paper (extra per page)',       'other',      'page', 54),
    ('sticker',            'Sticker sheet · A4',                'other',      'item', 55),
    ('envelope',           'Envelope',                          'other',      'item', 56),
    ('visiting_cards',     'Visiting cards · 100 pcs',          'other',      'item', 57),
    ('rubber_stamp',       'Rubber stamp',                      'other',      'item', 58)
  ) as v (key, name, category, unit, sort);
  return new;
end;
$$;
