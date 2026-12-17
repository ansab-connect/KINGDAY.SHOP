-- 0076 Courier charge (approximate, from Delhivery's rate API) saved with the shipment when booked.
-- Down (manual): alter table public.shipments drop column courier_charge;
begin;
alter table public.shipments
  add column if not exists courier_charge integer check (courier_charge is null or courier_charge >= 0);
comment on column public.shipments.courier_charge is 'Approximate courier charge in paise (incl. tax), from the courier''s rate API at booking.';
commit;
