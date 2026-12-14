-- 0070 BEST FIT: one-way / two-way travel for the inspection charge.
-- Two-way = distance counted there and back (km × rate × 2). Default one-way (same as before).
-- Down (manual): drop columns service_bookings.trip_ways, inspection_pre_invoices.trip_ways; drop function public.set_trip_ways; re-run 0040 create_inspection_pre_invoice.
alter table public.service_bookings add column if not exists trip_ways smallint not null default 1 check (trip_ways in (1, 2));
alter table public.inspection_pre_invoices add column if not exists trip_ways smallint not null default 1 check (trip_ways in (1, 2));

create or replace function public.set_trip_ways(p_booking uuid, p_ways smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can('service', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_ways not in (1, 2) then
    raise exception 'Choose one-way or two-way' using errcode = '22023';
  end if;
  update public.service_bookings set trip_ways = p_ways where id = p_booking;
end;
$$;
revoke all on function public.set_trip_ways(uuid, smallint) from public, anon;
grant execute on function public.set_trip_ways(uuid, smallint) to authenticated;

create or replace function public.create_inspection_pre_invoice(p_booking uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.service_bookings%rowtype;
  s public.inspection_slabs;
  v_tax numeric := coalesce((select (value ->> 'tax_percent')::numeric from public.store_settings where key = 'best_fit.pre_invoice'), 0);
  v_charge integer;
  v_tax_amount integer;
  v_number text;
begin
  if not private.can('service', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into b from public.service_bookings where id = p_booking for update;
  if not found then
    raise exception 'booking not found' using errcode = 'P0002';
  end if;
  if b.status = 'cancelled' then
    raise exception 'This booking is cancelled' using errcode = '22023';
  end if;
  if (select kind from public.service_modes where slug = b.service_mode) <> 'visit' then
    raise exception 'Service-centre bookings have no travel inspection charge' using errcode = '22023';
  end if;
  if b.verified_distance_km is null then
    raise exception 'Verify the actual road distance first' using errcode = '22023';
  end if;
  if exists (select 1 from public.inspection_pre_invoices where booking_id = p_booking and status = 'issued') then
    raise exception 'A pre-invoice already exists for this booking' using errcode = '23505';
  end if;
  s := private.inspection_slab_for(b.verified_distance_km, current_date);
  if s.id is null then
    raise exception 'No active inspection slab covers % km', b.verified_distance_km using errcode = '22023';
  end if;
  v_charge := round(b.verified_distance_km * s.rate_paise * coalesce(b.trip_ways, 1));
  v_tax_amount := round(v_charge * v_tax / 100);
  insert into public.inspection_pre_invoices (
    booking_id, customer_id, customer_name, customer_mobile, customer_address, service_type_label, service_mode,
    distance_km, trip_ways, slab_id, slab_code, slab_min_km, slab_max_km, rate_paise, charge_paise, tax_percent, tax_paise, total_paise, company
  ) values (
    b.id, b.customer_id, b.customer_name, b.mobile, coalesce(b.address, (select c.name || ', ' || c.address from public.service_centres c where c.id = b.service_centre_id)),
    coalesce(b.service_type_label, b.service_type), b.service_mode,
    b.verified_distance_km, coalesce(b.trip_ways, 1), s.id, s.code, s.min_km, s.max_km, s.rate_paise, v_charge, v_tax, v_tax_amount, v_charge + v_tax_amount,
    coalesce((select value from public.store_settings where key = 'best_fit.company'), '{}')
  ) returning invoice_number into v_number;
  perform private.notify(b.customer_id, 'Inspection pre-invoice ' || v_number, 'Service ' || b.booking_code || ' · inspection charge ready', '/account/service');
  return v_number;
end;
$$;
revoke all on function public.create_inspection_pre_invoice(uuid) from public, anon;
grant execute on function public.create_inspection_pre_invoice(uuid) to authenticated;
select 'migration_0070_ok' as result;
