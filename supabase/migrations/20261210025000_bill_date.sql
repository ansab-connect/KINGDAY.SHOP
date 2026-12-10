-- 0066: back-dated counter bills.
-- create_bill_on(p) = create_bill(p), then, if p.bill_date is an earlier day (up to 90 days back),
-- moves the bill (and its cash/bank entries) to that day, keeping the time of day. One transaction.

create or replace function public.create_bill_on(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb := public.create_bill(p);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_date date := nullif(p ->> 'bill_date', '')::date;
  v_id uuid := (v_res ->> 'id')::uuid;
begin
  if v_date is null or v_date = v_today then
    return v_res;
  end if;
  if v_date > v_today then
    raise exception 'bill date cannot be in the future' using errcode = '22023';
  end if;
  if v_date < v_today - 90 then
    raise exception 'bill date is too old' using errcode = '22023';
  end if;

  update public.bills
     set created_at = created_at - make_interval(days => v_today - v_date)
   where id = v_id;
  update public.money_txns
     set txn_date = v_date
   where ref_type = 'bill_payment'
     and ref_id in (select id from public.bill_payments where bill_id = v_id);
  update public.stock_movements
     set created_at = created_at - make_interval(days => v_today - v_date)
   where reference_type = 'bill' and reference_id = v_id;
  return v_res;
end;
$$;

revoke all on function public.create_bill_on(jsonb) from public, anon;
grant execute on function public.create_bill_on(jsonb) to authenticated;

select 'migration_0066_ok' as result;
