-- 0065 Banks & cash (owner, 2026-12-10).
--   money_accounts: "Cash in hand" plus every bank account (owner's, or anyone else's the money goes to),
--     with opening balance. One bank can be the default for UPI / card / bank transfer.
--   money_txns: every rupee in or out of an account. Written automatically for
--     sale/service bill payments (each split row goes to its own account: cash → Cash, UPI → the bank picked),
--     purchase payments (paid from the account picked on the purchase),
--   and by hand for deposit, withdraw, transfer between accounts, and party receipts/payments (split allowed).
--   Cancelled bills / purchases cancel their money rows. Balance = opening + in − out (cancelled rows never count).
-- Down (manual): drop the triggers/functions below; drop table money_txns, money_accounts;
--   alter table bill_payments drop column account_id; alter table purchase_bills drop column paid_from_account;
--   restore public.create_bill from 20261122003400.

create table if not exists public.money_accounts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('cash', 'bank')),
  name text not null check (char_length(trim(name)) between 2 and 80),
  holder text check (char_length(holder) <= 80),
  bank_name text check (char_length(bank_name) <= 80),
  account_last4 text check (account_last4 is null or account_last4 ~ '^[0-9]{4}$'),
  upi_id text check (char_length(upi_id) <= 80),
  opening_paise bigint not null default 0,
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists money_accounts_one_default on public.money_accounts (is_default) where is_default;

create table if not exists public.money_txns (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.money_accounts (id) on delete restrict,
  txn_date date not null default current_date,
  direction text not null check (direction in ('in', 'out')),
  amount_paise bigint not null check (amount_paise > 0),
  kind text not null check (kind in ('sale', 'purchase', 'deposit', 'withdraw', 'transfer', 'party_in', 'party_out', 'expense', 'adjustment')),
  method text check (method in ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other')),
  party_kind text check (party_kind in ('customer', 'supplier')),
  party_key text check (char_length(party_key) <= 200),
  party_name text check (char_length(party_name) <= 120),
  ref_type text check (ref_type in ('bill_payment', 'purchase')),
  ref_id uuid,
  group_id uuid,
  note text check (char_length(note) <= 300),
  cancelled boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists money_txns_account_idx on public.money_txns (account_id, txn_date desc);
create index if not exists money_txns_party_idx on public.money_txns (party_key) where party_key is not null;
create unique index if not exists money_txns_ref_idx on public.money_txns (ref_type, ref_id) where ref_type is not null;

alter table public.money_accounts enable row level security;
alter table public.money_txns enable row level security;
drop policy if exists "money_accounts: staff read" on public.money_accounts;
create policy "money_accounts: staff read" on public.money_accounts for select to authenticated using (private.is_staff());
drop policy if exists "money_accounts: accounts edit" on public.money_accounts;
create policy "money_accounts: accounts edit" on public.money_accounts for all to authenticated
  using ((select private.can('accounts', 'edit'))) with check ((select private.can('accounts', 'edit')));
drop policy if exists "money_txns: accounts read" on public.money_txns;
create policy "money_txns: accounts read" on public.money_txns for select to authenticated using ((select private.can('accounts', 'view')));
-- By hand: only manual kinds (bill / purchase rows come from triggers).
drop policy if exists "money_txns: accounts add" on public.money_txns;
create policy "money_txns: accounts add" on public.money_txns for insert to authenticated
  with check ((select private.can('accounts', 'edit')) and ref_type is null and kind in ('deposit', 'withdraw', 'transfer', 'party_in', 'party_out', 'adjustment'));
drop policy if exists "money_txns: accounts cancel" on public.money_txns;
create policy "money_txns: accounts cancel" on public.money_txns for update to authenticated
  using ((select private.can('accounts', 'edit')) and ref_type is null) with check ((select private.can('accounts', 'edit')) and ref_type is null);
revoke delete on public.money_txns from anon, authenticated;

insert into public.money_accounts (kind, name, sort_order)
select 'cash', 'Cash in hand', 0 where not exists (select 1 from public.money_accounts where kind = 'cash');

-- Which account a payment method goes to when none was picked.
create or replace function private.default_money_account(p_method text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.money_accounts
   where is_active and (case when p_method = 'cash' then kind = 'cash' else kind = 'bank' end)
   order by is_default desc, sort_order, created_at
   limit 1;
$$;

-- ---------------------------------------------------------------- Bill payments
alter table public.bill_payments add column if not exists account_id uuid references public.money_accounts (id) on delete set null;

create or replace function private.bill_payment_money()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare b record; v_acc uuid;
begin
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
drop trigger if exists bill_payments_money on public.bill_payments;
create trigger bill_payments_money after insert on public.bill_payments
  for each row execute function private.bill_payment_money();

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
  end if;
  return new;
end;
$$;
drop trigger if exists bills_cancel_money on public.bills;
create trigger bills_cancel_money after update of status on public.bills
  for each row execute function private.bill_cancel_money();

create or replace function public.create_bill(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := p ->> 'kind';
  v_id uuid := gen_random_uuid();
  v_number text;
  v_item jsonb;
  v_pos integer := 0;
  v_variant uuid;
  v_qty integer;
  v_price integer;
  v_desc text;
  v_sku text;
  v_subtotal integer := 0;
  v_discount integer := coalesce((p ->> 'discount')::integer, 0);
  v_paid integer := 0;
  v_method text;
  v_pay jsonb;
  v_customer uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_code text;
  v_total integer;
  v_on_hand integer;
  v_reserved integer;
begin
  if v_kind not in ('sale', 'service') then
    raise exception 'unknown bill type' using errcode = '22023';
  end if;
  if not private.is_staff() or not (
    (v_kind = 'sale' and (private.can('orders', 'create') or private.can('orders', 'edit')))
    or (v_kind = 'service' and (private.can('billing', 'create') or private.can('service', 'edit')))
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'add at least one item' using errcode = '22023';
  end if;
  if jsonb_array_length(p -> 'items') > 60 then
    raise exception 'too many items' using errcode = '22023';
  end if;

  if v_customer is not null then
    select customer_code into v_code from public.profiles where id = v_customer;
    if not found then
      raise exception 'unknown customer' using errcode = 'P0002';
    end if;
  elsif nullif(trim(p ->> 'customer_phone'), '') is not null then
    -- The phone number is the customer's key: link the bill to the account with that mobile.
    select id, customer_code into v_customer, v_code from public.profiles
     where mobile_e164 = private.normalize_mobile(p ->> 'customer_phone') and customer_code is not null
     limit 1;
  end if;
  if jsonb_typeof(coalesce(p -> 'payments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'payments', '[]'::jsonb)) > 6 then
    raise exception 'too many payments' using errcode = '22023';
  end if;

  v_number := case v_kind
    when 'sale' then 'KD-SL-' || lpad(nextval('private.bill_sale_seq')::text, 6, '0')
    else 'KD-SV-' || lpad(nextval('private.bill_service_seq')::text, 6, '0') end;

  -- Header first (totals fixed below), so the items can reference it.
  insert into public.bills (id, bill_number, kind, customer_id, customer_code, customer_name, customer_phone, customer_address, vehicle, note,
                            subtotal, discount, grand_total, amount_paid, payment_method, payment_status, created_by)
  values (v_id, v_number, v_kind, v_customer, v_code, trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''),
          nullif(trim(p ->> 'customer_address'), ''), nullif(trim(p ->> 'vehicle'), ''), nullif(trim(p ->> 'note'), ''),
          0, 0, 0, 0, null, 'unpaid', (select auth.uid()));

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_pos := v_pos + 1;
    v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
    v_qty := (v_item ->> 'quantity')::integer;
    v_price := (v_item ->> 'unit_price')::integer;
    v_desc := trim(v_item ->> 'description');
    v_sku := null;

    if v_variant is not null then
      if v_kind <> 'sale' then
        raise exception 'products can only be added to a sale bill' using errcode = '22023';
      end if;
      select pv.sku, coalesce(nullif(v_desc, ''), pr.name || case when pv.name <> 'Default' then ' (' || pv.name || ')' else '' end)
        into v_sku, v_desc
        from public.product_variants pv join public.products pr on pr.id = pv.product_id
        where pv.id = v_variant;
      if not found then
        raise exception 'unknown product' using errcode = 'P0002';
      end if;

      select on_hand, reserved into v_on_hand, v_reserved from public.inventory where variant_id = v_variant for update;
      if coalesce(v_on_hand, 0) - coalesce(v_reserved, 0) < v_qty then
        raise exception 'not enough stock for %: % available', v_desc, greatest(coalesce(v_on_hand, 0) - coalesce(v_reserved, 0), 0)
          using errcode = '23514';
      end if;
      update public.inventory set on_hand = on_hand - v_qty where variant_id = v_variant;
      insert into public.stock_movements (variant_id, type, quantity, balance_after, reference_type, reference_id, reason, created_by)
      values (v_variant, 'sale', -v_qty, v_on_hand - v_qty, 'bill', v_id, 'Counter sale ' || v_number, (select auth.uid()));
    end if;

    insert into public.bill_items (bill_id, position, variant_id, sku, description, quantity, unit_price, line_total)
    values (v_id, v_pos, v_variant, v_sku, left(v_desc, 200), v_qty, v_price, v_qty * v_price);
    v_subtotal := v_subtotal + v_qty * v_price;
  end loop;

  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'discount is larger than the total' using errcode = '22023';
  end if;
  v_total := v_subtotal - v_discount;

  v_pos := 0;
  for v_pay in select * from jsonb_array_elements(coalesce(p -> 'payments', '[]'::jsonb)) loop
    if coalesce((v_pay ->> 'amount')::integer, 0) <= 0 then
      continue;
    end if;
    if (v_pay ->> 'method') not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
      raise exception 'choose how the customer paid' using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
    insert into public.bill_payments (bill_id, position, method, amount, reference, account_id)
    values (v_id, v_pos, v_pay ->> 'method', (v_pay ->> 'amount')::integer, left(nullif(trim(v_pay ->> 'reference'), ''), 80),
            (select a.id from public.money_accounts a where a.id = nullif(v_pay ->> 'account_id', '')::uuid and a.is_active));
    v_paid := v_paid + (v_pay ->> 'amount')::integer;
    v_method := case when v_method is null or v_method = v_pay ->> 'method' then v_pay ->> 'method' else 'mixed' end;
  end loop;
  if v_paid > v_total then
    raise exception 'amount paid is more than the total' using errcode = '22023';
  end if;

  update public.bills
     set subtotal = v_subtotal, discount = v_discount, grand_total = v_total, amount_paid = v_paid,
         payment_method = v_method,
         payment_status = case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end
   where id = v_id;

  return jsonb_build_object('id', v_id, 'number', v_number);
end;
$$;

-- ---------------------------------------------------------------- Purchases
alter table public.purchase_bills add column if not exists paid_from_account uuid references public.money_accounts (id) on delete set null;

-- One money row per purchase, kept equal to what was paid (paid_paise) from the account picked.
create or replace function private.purchase_money()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text := case new.payment_mode when 'bank' then 'bank_transfer' when 'credit' then null else new.payment_mode end;
  v_acc uuid;
  v_amt bigint := least(coalesce(new.paid_paise, 0), coalesce(new.total_paise, 0));
begin
  -- Purchases saved before banks existed stay out unless an account is picked for them.
  if new.created_at < timestamptz '2026-12-10 12:00+00' and new.paid_from_account is null then return new; end if;
  v_acc := coalesce(new.paid_from_account, private.default_money_account(coalesce(v_mode, 'cash')));
  if new.status = 'cancelled' or v_amt <= 0 or v_acc is null then
    update public.money_txns set cancelled = true where ref_type = 'purchase' and ref_id = new.id and not cancelled;
    return new;
  end if;
  insert into public.money_txns (account_id, txn_date, direction, amount_paise, kind, method, party_kind, party_name, ref_type, ref_id, note)
  values (v_acc, new.bill_date, 'out', v_amt, 'purchase', case when v_mode in ('cash', 'upi', 'card', 'bank_transfer') then v_mode else 'other' end,
          'supplier', new.supplier_name, 'purchase', new.id, left(coalesce(new.supplier_bill_no, new.bill_number), 300))
  on conflict (ref_type, ref_id) where ref_type is not null do update
    set account_id = excluded.account_id, txn_date = excluded.txn_date, amount_paise = excluded.amount_paise,
        method = excluded.method, party_name = excluded.party_name, note = excluded.note, cancelled = false;
  return new;
end;
$$;
drop trigger if exists purchase_bills_money on public.purchase_bills;
create trigger purchase_bills_money after insert or update on public.purchase_bills
  for each row execute function private.purchase_money();

select 'migration_0065_ok' as result, (select count(*) from public.money_accounts) as accounts;
