-- 0067: Advances for a future sale (owner, 2026-12-10).
--   bill_advances: money taken now (cash / UPI → bank) for a sale bill that will be made later.
--   Open advances show on the admin dashboard until a sale bill uses them, so nobody forgets to bill.
--   The money goes into cash/bank when the advance is taken (money_txns kind 'advance').
--   On the sale bill the advance is a payment row with method 'advance' (no second money entry).
--   Cancelling that bill re-opens the advance; cancelling an advance (refund) cancels its money entry.
-- Requires 0066 (create_bill_on). Down (manual): restore create_bill_on from 0066, drop table bill_advances,
--   drop the functions below, restore the old check constraints.

create sequence if not exists private.bill_advance_seq;

create table if not exists public.bill_advances (
  id uuid primary key default gen_random_uuid(),
  advance_number text not null unique,
  customer_id uuid not null references public.profiles (id) on delete restrict,
  customer_code text,
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  customer_phone text check (char_length(customer_phone) <= 20),
  amount integer not null check (amount > 0 and amount <= 10000000),
  method text not null check (method in ('cash', 'upi', 'card', 'bank_transfer', 'other', 'mixed')),
  note text check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'used', 'cancelled')),
  bill_id uuid references public.bills (id) on delete set null,
  used_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists bill_advances_open_idx on public.bill_advances (customer_id) where status = 'open';
create index if not exists bill_advances_bill_idx on public.bill_advances (bill_id) where bill_id is not null;

alter table public.bill_advances enable row level security;
drop policy if exists "bill_advances: staff read" on public.bill_advances;
create policy "bill_advances: staff read" on public.bill_advances for select to authenticated
  using (private.is_staff() and (private.can('orders', 'view') or private.can('billing', 'view')));
drop policy if exists "bill_advances: customer reads own" on public.bill_advances;
create policy "bill_advances: customer reads own" on public.bill_advances for select to authenticated
  using (customer_id = (select auth.uid()));
revoke insert, update, delete on public.bill_advances from anon, authenticated;

-- 'advance' becomes a payment method on bills and a kind / ref of money rows.
alter table public.bill_payments drop constraint if exists bill_payments_method_check;
alter table public.bill_payments add constraint bill_payments_method_check
  check (method in ('cash', 'upi', 'card', 'bank_transfer', 'other', 'advance'));
alter table public.bills drop constraint if exists bills_payment_method_check;
alter table public.bills add constraint bills_payment_method_check
  check (payment_method in ('cash', 'upi', 'card', 'bank_transfer', 'other', 'mixed', 'advance'));
alter table public.money_txns drop constraint if exists money_txns_kind_check;
alter table public.money_txns add constraint money_txns_kind_check
  check (kind in ('sale', 'purchase', 'deposit', 'withdraw', 'transfer', 'party_in', 'party_out', 'expense', 'adjustment', 'advance'));
alter table public.money_txns drop constraint if exists money_txns_ref_type_check;
alter table public.money_txns add constraint money_txns_ref_type_check
  check (ref_type in ('bill_payment', 'purchase', 'advance'));

-- Advance payments on a bill are not new money: skip the money row.
create or replace function private.bill_payment_money()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare b record; v_acc uuid;
begin
  if new.method = 'advance' then return new; end if;
  select kind, bill_number, customer_id, customer_name, customer_phone, created_at into b from public.bills where id = new.bill_id;
  v_acc := coalesce(new.account_id, private.default_money_account(new.method));
  if v_acc is null then return new; end if;
  if new.account_id is null then update public.bill_payments set account_id = v_acc where id = new.id; end if;
  insert into public.money_txns (account_id, txn_date, direction, amount_paise, kind, method, party_kind, party_name, ref_type, ref_id, note)
  values (v_acc, (b.created_at at time zone 'Asia/Kolkata')::date, 'in', new.amount, 'sale', new.method, 'customer', b.customer_name,
          'bill_payment', new.id, left(b.bill_number, 300))
  on conflict do nothing;
  return new;
end;
$$;

-- Cancelling a bill: its money rows are cancelled (as before) and its advances are open again.
create or replace function private.bill_cancel_money()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.money_txns set cancelled = true
     where ref_type = 'bill_payment' and ref_id in (select id from public.bill_payments where bill_id = new.id);
    update public.bill_advances set status = 'open', bill_id = null, used_at = null
     where bill_id = new.id and status = 'used';
  end if;
  return new;
end;
$$;

-- p: { customer_id, note, payments: [{ method, amount, reference?, account_id? }] }
create or replace function public.create_advance(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_number text;
  v_cust record;
  v_pay jsonb;
  v_amt integer;
  v_total integer := 0;
  v_method text;
  v_acc uuid;
  v_group uuid := gen_random_uuid();
begin
  if not private.is_staff() or not (private.can('orders', 'create') or private.can('orders', 'edit')) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select id, customer_code, coalesce(nullif(trim(full_name), ''), 'Customer') as name, phone into v_cust
    from public.profiles where id = nullif(p ->> 'customer_id', '')::uuid;
  if not found then
    raise exception 'unknown customer' using errcode = 'P0002';
  end if;
  if jsonb_typeof(coalesce(p -> 'payments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'payments', '[]'::jsonb)) > 6 then
    raise exception 'too many payments' using errcode = '22023';
  end if;

  v_number := 'KD-ADV-' || lpad(nextval('private.bill_advance_seq')::text, 6, '0');
  for v_pay in select * from jsonb_array_elements(coalesce(p -> 'payments', '[]'::jsonb)) loop
    v_amt := coalesce((v_pay ->> 'amount')::integer, 0);
    if v_amt <= 0 then continue; end if;
    if (v_pay ->> 'method') not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
      raise exception 'choose how the customer paid' using errcode = '22023';
    end if;
    v_total := v_total + v_amt;
    v_method := case when v_method is null or v_method = v_pay ->> 'method' then v_pay ->> 'method' else 'mixed' end;
    v_acc := coalesce((select a.id from public.money_accounts a where a.id = nullif(v_pay ->> 'account_id', '')::uuid and a.is_active),
                      private.default_money_account(v_pay ->> 'method'));
    if v_acc is not null then
      insert into public.money_txns (account_id, txn_date, direction, amount_paise, kind, method, party_kind, party_name, group_id, note, created_by)
      values (v_acc, (now() at time zone 'Asia/Kolkata')::date, 'in', v_amt, 'advance', v_pay ->> 'method', 'customer', v_cust.name, v_group,
              left(v_number || coalesce(' · ' || nullif(trim(v_pay ->> 'reference'), ''), ''), 300), (select auth.uid()));
    end if;
  end loop;
  if v_total <= 0 then
    raise exception 'enter the advance amount' using errcode = '22023';
  end if;

  insert into public.bill_advances (id, advance_number, customer_id, customer_code, customer_name, customer_phone, amount, method, note)
  values (v_id, v_number, v_cust.id, v_cust.customer_code, v_cust.name, v_cust.phone, v_total, v_method, nullif(left(trim(p ->> 'note'), 500), ''));
  -- Link the money rows to the advance (group_id = advance id makes them easy to find and cancel).
  update public.money_txns set group_id = v_id where group_id = v_group;
  return jsonb_build_object('id', v_id, 'number', v_number, 'amount', v_total);
end;
$$;

-- Refund / mistake: cancel an open advance and its money rows.
create or replace function public.cancel_advance(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() or not (private.can('orders', 'edit') or private.can('orders', 'delete')) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.bill_advances set status = 'cancelled', cancel_reason = nullif(left(trim(p_reason), 300), '')
   where id = p_id and status = 'open';
  if not found then
    raise exception 'advance is not open' using errcode = '22023';
  end if;
  update public.money_txns set cancelled = true where kind = 'advance' and group_id = p_id;
end;
$$;

-- create_bill_on (0066) + p.advance_ids: open advances of the bill's customer become 'advance' payment rows.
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
  update public.stock_movements
     set created_at = created_at - make_interval(days => v_today - v_date)
   where reference_type = 'bill' and reference_id = v_id;
  return v_res;
end;
$$;

revoke all on function public.create_advance(jsonb) from public, anon;
revoke all on function public.cancel_advance(uuid, text) from public, anon;
grant execute on function public.create_advance(jsonb) to authenticated;
grant execute on function public.cancel_advance(uuid, text) to authenticated;

select 'migration_0067_ok' as result;
