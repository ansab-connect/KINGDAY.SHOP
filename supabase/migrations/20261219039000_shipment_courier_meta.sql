-- 0079 Courier references kept with a shipment (e.g. Shiprocket order and shipment ids, for label and cancel).
-- Down (manual): alter table public.shipments drop column courier_meta;
begin;
alter table public.shipments add column if not exists courier_meta jsonb not null default '{}'::jsonb;
comment on column public.shipments.courier_meta is 'Courier ids for this shipment, e.g. {"sr_order_id":1,"sr_shipment_id":2,"courier":"Delhivery Surface"}.';
commit;
