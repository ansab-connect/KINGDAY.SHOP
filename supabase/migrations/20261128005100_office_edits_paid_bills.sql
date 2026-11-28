-- The office (service managers) can change a paid service bill; technicians still can't.
create or replace function private.assert_bill_open(p_booking uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.service_bookings b where b.id = p_booking and b.status = 'cancelled') then
    raise exception 'This booking is cancelled' using errcode = '22023';
  end if;
  if not private.is_service_manager()
     and exists (select 1 from public.service_invoices i where i.booking_id = p_booking and i.payment_status = 'paid') then
    raise exception 'This bill is paid; ask the office to change it' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.assert_bill_open(uuid) from public;
