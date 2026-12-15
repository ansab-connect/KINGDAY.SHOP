-- 0074 Back-dated bills: the stock ledger stays append-only, except moving a bill's own stock rows
-- to the bill date (only created_at, only inside create_bill_on). Before this, back-dated sale bills failed.
-- Down (manual): recreate private.prevent_ledger_changes trigger on stock_movements; re-run 0067 create_bill_on.
create or replace function private.stock_ledger_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and current_setting('kingday.backdate', true) = 'on'
     and (to_jsonb(new) - 'created_at') = (to_jsonb(old) - 'created_at') then
    return new;
  end if;
  raise exception 'stock_movements is append-only';
end;
$$;
drop trigger if exists stock_movements_append_only on public.stock_movements;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.stock_ledger_guard();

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
  v_bill record;
  v_adv record;
  v_pos integer;
  v_used integer := 0;
begin
  if jsonb_typeof(p -> 'advance_ids') = 'array' and jsonb_array_length(p -> 'advance_ids') > 0 then
    select id, kind, customer_id, grand_total, amount_paid into v_bill from public.bills where id = v_id;
    if v_bill.kind <> 'sale' then
      raise exception 'advances can only be used on a sale bill' using errcode = '22023';
    end if;
    select coalesce(max(position), 0) into v_pos from public.bill_payments where bill_id = v_id;
    for v_adv in
      select a.id, a.advance_number, a.amount from public.bill_advances a
       where a.id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'advance_ids') x)
         and a.status = 'open' and a.customer_id = v_bill.customer_id
       for update
    loop
      v_pos := v_pos + 1;
      insert into public.bill_payments (bill_id, position, method, amount, reference)
      values (v_id, v_pos, 'advance', v_adv.amount, v_adv.advance_number);
      update public.bill_advances set status = 'used', bill_id = v_id, used_at = now() where id = v_adv.id;
      v_used := v_used + v_adv.amount;
    end loop;
    if v_used <> (select coalesce(sum(a.amount), 0) from public.bill_advances a
                   where a.id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'advance_ids') x)) then
      raise exception 'advance already used or not this customer' using errcode = '22023';
    end if;
    if v_bill.amount_paid + v_used > v_bill.grand_total then
      raise exception 'advance is more than the bill total' using errcode = '22023';
    end if;
    update public.bills
       set amount_paid = amount_paid + v_used,
           payment_method = case when payment_method is null then 'advance' else 'mixed' end,
           payment_status = case when amount_paid + v_used >= grand_total then 'paid' when amount_paid + v_used > 0 then 'partial' else 'unpaid' end
     where id = v_id;
  end if;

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
  perform set_config('kingday.backdate', 'on', true);
  update public.stock_movements
     set created_at = created_at - make_interval(days => v_today - v_date)
   where reference_type = 'bill' and reference_id = v_id;
  perform set_config('kingday.backdate', '', true);
  return v_res;
end;
$$;
revoke all on function public.create_bill_on(jsonb) from public, anon;
grant execute on function public.create_bill_on(jsonb) to authenticated;
select 'migration_0074_ok' as result;
