-- 0075 Package (box) size and weight on products, for courier bookings (Delhivery).
-- Filled in the product editor or from a purchase entry; used when an order is sent to Delhivery.
-- Down (manual): alter table public.products drop column pkg_length_cm, drop column pkg_width_cm,
--   drop column pkg_height_cm, drop column pkg_weight_kg, drop column pkg_type;
begin;

alter table public.products
  add column if not exists pkg_length_cm numeric(6,1) check (pkg_length_cm is null or (pkg_length_cm > 0 and pkg_length_cm <= 500)),
  add column if not exists pkg_width_cm numeric(6,1) check (pkg_width_cm is null or (pkg_width_cm > 0 and pkg_width_cm <= 500)),
  add column if not exists pkg_height_cm numeric(6,1) check (pkg_height_cm is null or (pkg_height_cm > 0 and pkg_height_cm <= 500)),
  -- Gross (dead) weight of the packed box, in kg.
  add column if not exists pkg_weight_kg numeric(7,3) check (pkg_weight_kg is null or (pkg_weight_kg > 0 and pkg_weight_kg <= 500)),
  add column if not exists pkg_type text check (pkg_type is null or char_length(pkg_type) <= 40);

comment on column public.products.pkg_weight_kg is 'Gross (dead) weight of the packed box in kg, for courier bookings.';
comment on column public.products.pkg_type is 'Box / package type for courier bookings, e.g. Box, Polybag.';

commit;
