-- 0056 Billing documents (UPDATE ONLY: existing orders, bills and invoices are kept as they are).
--   A. Customer Estimation Bill = the KING DAY bill of an order (no table: built from the order).
--   B. GST Tax Invoice (MOTHERBITS TECHNOLOGIES LLP): new table gst_invoices with drafts, gap-free
--      "MBT KD 00001" numbers given only when a draft is issued, snapshots, cancel (never edit) after issue.
--      Only ISSUED invoices count in GST Returns. Older GST bills (orders.gst_details / GST-mode orders
--      placed before this migration) keep counting as before.
--   C. BEST FIT service invoices / pre-invoices: own number prefix (BF-SI- / BF-PI-) for new ones.
--   Billing address (account) kept apart from delivery addresses, snapshot on each order.
-- Down (manual): drop table public.gst_invoices; drop table private.document_counters;
--   drop functions issue_gst_invoice, cancel_gst_invoice, set_gst_invoice_numbering, gst_invoice_numbering,
--   private.guard_gst_invoice, private.snapshot_order_billing; drop trigger orders_snapshot_billing;
--   alter table profiles/orders drop column billing_address; restore the KD-SI-/KD-PI- defaults;
--   delete store_settings 'billing.%' and 'tax.gst_invoice_cutover'.

-- ================================================================ Billing address
alter table public.profiles add column if not exists billing_address jsonb
  check (billing_address is null or (jsonb_typeof(billing_address) = 'object' and length(billing_address::text) <= 2000));
alter table public.orders add column if not exists billing_address jsonb
  check (billing_address is null or jsonb_typeof(billing_address) = 'object');

-- The order keeps the account's billing address as it was when the order was placed.
-- It is never filled from the delivery address.
create or replace function private.snapshot_order_billing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.billing_address is null and new.user_id is not null then
    select p.billing_address into new.billing_address from public.profiles p where p.id = new.user_id;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_snapshot_billing on public.orders;
create trigger orders_snapshot_billing before insert on public.orders
  for each row execute function private.snapshot_order_billing();

-- ================================================================ Document numbers
create table if not exists private.document_counters (
  key text primary key,
  prefix text not null check (char_length(prefix) <= 20),
  pad integer not null default 5 check (pad between 1 and 10),
  next_value bigint not null check (next_value >= 1)
);
insert into private.document_counters (key, prefix, pad, next_value) values ('gst_invoice', 'MBT KD ', 5, 1)
on conflict (key) do nothing;

-- ================================================================ GST tax invoices
create table public.gst_invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'issued', 'cancelled')),
  invoice_number text unique,
  invoice_date date,
  tax_type text not null default 'intra' check (tax_type in ('intra', 'inter')),
  place_of_supply text check (char_length(place_of_supply) <= 60),
  prices_include_gst boolean not null default true,
  seller jsonb,
  buyer jsonb not null default '{}' check (jsonb_typeof(buyer) = 'object'),
  ship_to jsonb check (ship_to is null or jsonb_typeof(ship_to) = 'object'),
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 100),
  charges jsonb not null default '[]' check (jsonb_typeof(charges) = 'array' and jsonb_array_length(charges) <= 20),
  taxable_total bigint not null default 0,
  cgst_total bigint not null default 0,
  sgst_total bigint not null default 0,
  igst_total bigint not null default 0,
  charges_total bigint not null default 0,
  grand_total bigint not null default 0,
  notes text check (char_length(notes) <= 500),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  issued_at timestamptz,
  issued_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  check ((status = 'draft') = (invoice_number is null))
);
create unique index gst_invoices_one_live_per_order on public.gst_invoices (order_id) where status <> 'cancelled';
create index gst_invoices_date_idx on public.gst_invoices (invoice_date) where status = 'issued';
create trigger gst_invoices_updated_at before update on public.gst_invoices for each row execute function private.set_updated_at();

-- Drafts are free to edit. Issuing (number + date + seller snapshot) only happens in issue_gst_invoice;
-- after that the invoice can only be cancelled (with a reason), never edited or deleted.
create or replace function private.guard_gst_invoice()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rpc boolean := coalesce(current_setting('kd.gst_invoice_rpc', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'An issued GST invoice cannot be deleted. Cancel it instead.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' and not v_rpc then
      raise exception 'New GST invoices start as drafts.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.status = 'draft' then
    if (new.status <> 'draft' or new.invoice_number is not null) and not v_rpc then
      raise exception 'Use Issue to give the invoice its number.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.status = 'issued' and new.status = 'cancelled' and v_rpc
     and new.invoice_number = old.invoice_number and new.lines = old.lines and new.grand_total = old.grand_total
     and new.buyer = old.buyer and new.invoice_date = old.invoice_date then
    return new;
  end if;
  raise exception 'An issued GST invoice cannot be changed. Cancel it and make a new one.' using errcode = '42501';
end;
$$;
create trigger gst_invoices_guard before insert or update or delete on public.gst_invoices
  for each row execute function private.guard_gst_invoice();

alter table public.gst_invoices enable row level security;
create policy "gst_invoices: accounts or order editors read" on public.gst_invoices for select to authenticated
  using ((select private.can('accounts', 'view')) or (select private.can('orders', 'edit')));
create policy "gst_invoices: draft insert" on public.gst_invoices for insert to authenticated
  with check (status = 'draft' and ((select private.can('accounts', 'edit')) or (select private.can('orders', 'edit'))));
create policy "gst_invoices: draft update" on public.gst_invoices for update to authenticated
  using (status = 'draft' and ((select private.can('accounts', 'edit')) or (select private.can('orders', 'edit'))))
  with check (status = 'draft' and ((select private.can('accounts', 'edit')) or (select private.can('orders', 'edit'))));
create policy "gst_invoices: draft delete" on public.gst_invoices for delete to authenticated
  using (status = 'draft' and ((select private.can('accounts', 'edit')) or (select private.can('orders', 'edit'))));
revoke all on public.gst_invoices from anon;

create or replace function public.issue_gst_invoice(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.gst_invoices%rowtype;
  v_seller jsonb;
  c private.document_counters%rowtype;
  v_number text;
begin
  if not (private.can('accounts', 'edit') or private.can('orders', 'edit')) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into v from public.gst_invoices where id = p_id for update;
  if not found then raise exception 'GST invoice not found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'This invoice is already issued.' using errcode = '22023'; end if;
  if jsonb_array_length(v.lines) = 0 then raise exception 'Add at least one product line.' using errcode = '22023'; end if;
  if coalesce(trim(v.buyer ->> 'name'), '') = '' then raise exception 'Enter the buyer''s name.' using errcode = '22023'; end if;
  select value into v_seller from public.store_settings where key = 'billing.gst_seller';
  if coalesce(trim(v_seller ->> 'legal_name'), '') = '' or coalesce(trim(v_seller ->> 'gstin'), '') = ''
     or coalesce(trim(v_seller ->> 'address'), '') = '' then
    raise exception 'Add the legal name, address and GSTIN in Settings → Billing & legal details first.' using errcode = '22023';
  end if;
  select * into c from private.document_counters where key = 'gst_invoice' for update;
  v_number := c.prefix || lpad(c.next_value::text, c.pad, '0');
  update private.document_counters set next_value = next_value + 1 where key = 'gst_invoice';
  perform set_config('kd.gst_invoice_rpc', 'on', true);
  update public.gst_invoices
     set status = 'issued', invoice_number = v_number, seller = v_seller,
         invoice_date = coalesce(invoice_date, (now() at time zone 'Asia/Kolkata')::date),
         issued_at = now(), issued_by = auth.uid()
   where id = p_id;
  perform set_config('kd.gst_invoice_rpc', '', true);
  return v_number;
end;
$$;

create or replace function public.cancel_gst_invoice(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can('accounts', 'edit') and not private.can('orders', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason for cancelling.' using errcode = '22023';
  end if;
  perform set_config('kd.gst_invoice_rpc', 'on', true);
  update public.gst_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = left(trim(p_reason), 300)
   where id = p_id and status = 'issued';
  if not found then
    perform set_config('kd.gst_invoice_rpc', '', true);
    raise exception 'Only an issued invoice can be cancelled.' using errcode = '22023';
  end if;
  perform set_config('kd.gst_invoice_rpc', '', true);
end;
$$;

create or replace function public.gst_invoice_numbering()
returns table (prefix text, pad integer, next_value bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.prefix, c.pad, c.next_value from private.document_counters c
   where c.key = 'gst_invoice' and (private.can('accounts', 'view') or private.can('settings', 'view') or private.can('orders', 'edit'));
$$;

-- Owner sets the series once (e.g. continue from MBT KD 00012). The next number can only move forward.
create or replace function public.set_gst_invoice_numbering(p_prefix text, p_next bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.document_counters%rowtype;
begin
  if not private.can('settings', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_prefix is null or char_length(p_prefix) > 20 or p_prefix !~ '^[A-Za-z0-9 /-]*$' then
    raise exception 'Prefix: letters, numbers, spaces, / or - (max 20).' using errcode = '22023';
  end if;
  select * into c from private.document_counters where key = 'gst_invoice' for update;
  if p_next is null or p_next < 1 or (p_prefix = c.prefix and p_next < c.next_value) then
    raise exception 'The next number can only go forward (now %).', c.next_value using errcode = '22023';
  end if;
  if exists (select 1 from public.gst_invoices where invoice_number = p_prefix || lpad(p_next::text, c.pad, '0')) then
    raise exception 'That number is already used.' using errcode = '22023';
  end if;
  update private.document_counters set prefix = p_prefix, next_value = p_next where key = 'gst_invoice';
end;
$$;

revoke all on function public.issue_gst_invoice(uuid), public.cancel_gst_invoice(uuid, text), public.gst_invoice_numbering(),
  public.set_gst_invoice_numbering(text, bigint) from public, anon;
grant execute on function public.issue_gst_invoice(uuid), public.cancel_gst_invoice(uuid, text), public.gst_invoice_numbering(),
  public.set_gst_invoice_numbering(text, bigint) to authenticated;

-- ================================================================ Settings (staff-only keys)
insert into public.store_settings (key, value, is_public) values
  ('tax.gst_invoice_cutover', to_jsonb(now()), false),
  -- Customer Estimation Bill header (the owner's details). No company name / GSTIN on it.
  ('billing.estimate', '{"name": "KING DAY", "address": "Puthiyappalam, Kozhikode", "phone": "9745939660"}', false),
  -- GST seller: only what is known. Address/GSTIN must be filled in Settings before the first issue.
  ('billing.gst_seller', jsonb_build_object('legal_name', 'MOTHERBITS TECHNOLOGIES LLP', 'address', '', 'state', 'Kerala',
     'gstin', coalesce((select value ->> 'gstin' from public.store_settings where key = 'best_fit.company'), ''), 'phone', '', 'email', ''), false),
  ('billing.best_fit', '{"name": "BEST FIT", "legal_name": "", "address": "", "phone": "", "email": "", "gstin": ""}', false)
on conflict (key) do nothing;

-- ================================================================ BEST FIT numbering + centre
alter table public.service_invoices alter column invoice_number set default ('BF-SI-' || lpad(nextval('private.service_invoice_seq')::text, 6, '0'));
alter table public.inspection_pre_invoices alter column invoice_number set default ('BF-PI-' || lpad(nextval('private.inspection_pre_invoice_seq')::text, 6, '0'));

-- (The official BEST FIT service centre is set up in 0057.)

select 'migration_0056_ok' as result;
