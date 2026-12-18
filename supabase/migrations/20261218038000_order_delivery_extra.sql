-- 0078 Extra delivery charge: the part of Delhivery's rate above what the store pays (₹200),
-- added to shipping_total at checkout. Kept here so it is never added twice.
-- Down (manual): alter table public.orders drop column delivery_extra;
begin;
alter table public.orders
  add column if not exists delivery_extra integer not null default 0 check (delivery_extra >= 0);
comment on column public.orders.delivery_extra is 'Paise added to shipping_total at checkout: Delhivery rate above the store-paid limit.';
commit;
