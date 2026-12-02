-- 0057 BEST FIT public site + GST purchases (UPDATE ONLY: existing bills, stock and centres are kept).
--   A. Official BEST FIT Service Centre (at the KING DAY Calicut location; one centre for now; the
--      table already supports more). Adds WhatsApp + Google Maps link to service_centres.
--   B. BEST FIT website statistics: store_settings 'best_fit.stats' (public), edited in admin.
--      Seeded as DEMO figures (flagged demo, shown with an "illustrative" note on the site).
--   C. Purchases get a type: 'gst' (GST purchase invoice) or 'estimate' (estimation bill, no GST);
--      every existing bill stays 'standard' (unchanged). Both new types go draft → received →
--      cancelled. Stock is added only when a purchase is marked received (never automatically for
--      an estimate) and is synced from its own stock movements: edit = only the difference,
--      cancel = reverse, re-saving never adds twice. A GST supplier + invoice number can't repeat.
--   D. Expenses: bill_type 'gst' (with GSTIN, invoice no., GST amount) or 'estimate'.
-- Down (manual): drop functions save_purchase_invoice, cancel_purchase_invoice,
--   private.sync_purchase_stock, private.guard_purchase_bill; drop the new columns on
--   purchase_bills / purchase_bill_items / service_centres / expenses; delete store_settings 'best_fit.stats'.

-- ================================================================ A. Service centre
alter table public.service_centres
  add column if not exists whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  add column if not exists maps_url text check (maps_url is null or (maps_url ~ '^https://' and char_length(maps_url) <= 500));

-- BEST FIT Service Centre at the KING DAY Calicut location, from the company details already saved (nothing invented:
-- empty when the company record has no value). Only when no centre exists yet.
insert into public.service_centres (name, address, town, phone, whatsapp, maps_url, sort_order, is_active)
select 'BEST FIT Service Centre',
       coalesce(nullif(trim(c.value ->> 'address'), ''), 'Kozhikode, Kerala'),
       'Kozhikode',
       nullif(trim(c.value ->> 'phone'), ''),
       nullif(regexp_replace(coalesce(c.value ->> 'whatsapp', ''), '[^0-9]', '', 'g'), ''),
       'https://maps.app.goo.gl/yS3JjEGGakws9qDJ9',
       0, true
  from (select (select value from public.store_settings where key = 'best_fit.company') as value) c
 where not exists (select 1 from public.service_centres);

update public.service_modes
   set title = 'Official Service Centre', title_ml = 'ഔദ്യോഗിക സർവീസ് സെന്റർ',
       description = 'Bring your product to the BEST FIT Service Centre in Calicut.'
 where slug = 'centre';

-- ================================================================ B. Website statistics
insert into public.store_settings (key, value, is_public) values
  ('best_fit.stats', jsonb_build_object('note', 'Illustrative figures', 'items', jsonb_build_array(
    jsonb_build_object('key', 'services_completed', 'label', 'Services completed', 'value', 500, 'suffix', '+', 'source', 'manual', 'demo', true, 'enabled', true),
    jsonb_build_object('key', 'active_users', 'label', 'Active users', 'value', 300, 'suffix', '+', 'source', 'manual', 'demo', true, 'enabled', true),
    jsonb_build_object('key', 'customers_served', 'label', 'Customers served', 'value', 450, 'suffix', '+', 'source', 'manual', 'demo', true, 'enabled', true),
    jsonb_build_object('key', 'service_centres', 'label', 'Service centres', 'value', 1, 'suffix', '', 'source', 'auto', 'demo', false, 'enabled', true),
    jsonb_build_object('key', 'technicians', 'label', 'Technicians', 'value', 5, 'suffix', '', 'source', 'manual', 'demo', true, 'enabled', true),
    jsonb_build_object('key', 'satisfaction', 'label', 'Customer satisfaction', 'value', 98, 'suffix', '%', 'source', 'manual', 'demo', true, 'enabled', true)
  )), true)
on conflict (key) do nothing;

-- ================================================================ C. GST purchases
alter table public.purchase_bills
  add column if not exists purchase_type text not null default 'standard' check (purchase_type in ('standard', 'gst', 'estimate')),
  add column if not exists status text not null default 'received' check (status in ('draft', 'received', 'cancelled')),
  add column if not exists tax_type text check (tax_type is null or tax_type in ('intra', 'inter')),
  add column if not exists place_of_supply text check (char_length(place_of_supply) <= 60),
  add column if not exists discount_paise bigint not null default 0 check (discount_paise >= 0),
  add column if not exists cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  add column if not exists sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  add column if not exists igst_paise bigint not null default 0 check (igst_paise >= 0),
  add column if not exists itc_status text not null default 'unreviewed' check (itc_status in ('unreviewed', 'eligible', 'ineligible')),
  add column if not exists received_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text check (char_length(cancel_reason) <= 300),
  add column if not exists client_key uuid,
  add column if not exists updated_at timestamptz not null default now();
create unique index if not exists purchase_bills_client_key on public.purchase_bills (client_key) where client_key is not null;
-- One live GST invoice per supplier + invoice number.
create unique index if not exists purchase_bills_gst_invoice_unique on public.purchase_bills
  (coalesce(supplier_gstin, lower(supplier_name)), lower(supplier_bill_no))
  where purchase_type = 'gst' and status <> 'cancelled';
create index if not exists purchase_bills_type_idx on public.purchase_bills (purchase_type, status, bill_date desc);

alter table public.purchase_bill_items
  add column if not exists hsn text check (char_length(hsn) <= 12),
  add column if not exists discount_paise bigint not null default 0 check (discount_paise >= 0),
  add column if not exists taxable_paise bigint,
  add column if not exists cgst_paise bigint not null default 0,
  add column if not exists sgst_paise bigint not null default 0,
  add column if not exists igst_paise bigint not null default 0,
  add column if not exists total_paise bigint;

drop trigger if exists audit_purchase_bill_items on public.purchase_bill_items;
create trigger audit_purchase_bill_items after insert or update or delete on public.purchase_bill_items
  for each row execute function private.write_audit();

-- Accounts can read GST purchases (register and reports) without the Purchases module.
drop policy if exists "purchase_bills: accounts read gst" on public.purchase_bills;
create policy "purchase_bills: accounts read gst" on public.purchase_bills for select to authenticated
  using (purchase_type = 'gst' and (select private.can('accounts', 'view')));
drop policy if exists "purchase_bill_items: accounts read gst" on public.purchase_bill_items;
create policy "purchase_bill_items: accounts read gst" on public.purchase_bill_items for select to authenticated
  using ((select private.can('accounts', 'view')) and exists (select 1 from public.purchase_bills b where b.id = bill_id and b.purchase_type = 'gst'));

-- The "edit notes" policy may change notes / payment / ITC review only; type, status and money
-- change only through the RPCs below (so stock and totals stay in step).
create or replace function private.guard_purchase_bill()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('kd.purchase_rpc', true), '') = 'on' then
    new.updated_at := now();
    return new;
  end if;
  -- Earlier ('standard') bills behave exactly as before 0057.
  if old.purchase_type = 'standard' and new.purchase_type = 'standard' and new.status = old.status then
    return new;
  end if;
  if (new.purchase_type, new.status, new.subtotal_paise, new.tax_paise, new.total_paise, new.other_charges_paise,
      new.discount_paise, new.cgst_paise, new.sgst_paise, new.igst_paise, new.tax_type, new.supplier_name,
      new.supplier_gstin, new.supplier_bill_no, new.bill_date, new.received_at, new.cancelled_at)
     is distinct from
     (old.purchase_type, old.status, old.subtotal_paise, old.tax_paise, old.total_paise, old.other_charges_paise,
      old.discount_paise, old.cgst_paise, old.sgst_paise, old.igst_paise, old.tax_type, old.supplier_name,
      old.supplier_gstin, old.supplier_bill_no, old.bill_date, old.received_at, old.cancelled_at) then
    raise exception 'Edit the purchase from its page (stock and totals are kept in step there).' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists purchase_bills_guard on public.purchase_bills;
create trigger purchase_bills_guard before update on public.purchase_bills
  for each row execute function private.guard_purchase_bill();

/**
 * Bring the stock of one purchase in line with what it should have added:
 * received → the sum of its lines per product; draft / cancelled → nothing.
 * What was already added is read from its own stock movements, so calling this twice
 * changes nothing, and an edit moves only the difference.
 */
create or replace function private.sync_purchase_stock(p_bill uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_new integer;
  v_no text;
begin
  select coalesce(supplier_bill_no, bill_number) into v_no from public.purchase_bills where id = p_bill;
  for r in
    with want as (
      select i.variant_id, sum(i.quantity)::integer q
        from public.purchase_bill_items i join public.purchase_bills b on b.id = i.bill_id
       where i.bill_id = p_bill and i.variant_id is not null and b.status = 'received'
       group by i.variant_id
    ), have as (
      select m.variant_id, sum(m.quantity)::integer q
        from public.stock_movements m
       where m.reference_type = 'purchase_bill' and m.reference_id = p_bill
       group by m.variant_id
    )
    select coalesce(w.variant_id, h.variant_id) variant_id, coalesce(w.q, 0) - coalesce(h.q, 0) delta
      from want w full join have h on h.variant_id = w.variant_id
     order by 1
  loop
    continue when r.delta = 0;
    begin
      update public.inventory set on_hand = on_hand + r.delta where variant_id = r.variant_id returning on_hand into v_new;
    exception when check_violation then
      raise exception 'Not enough stock left to take back % unit(s) of a product on this invoice (already sold). Adjust stock first.', -r.delta using errcode = '23514';
    end;
    if not found then
      raise exception 'unknown variant %', r.variant_id using errcode = 'P0002';
    end if;
    insert into public.stock_movements (variant_id, type, quantity, balance_after, reference_type, reference_id, reason, created_by)
    values (r.variant_id, case when r.delta > 0 then 'purchase'::public.stock_movement_type else 'adjustment'::public.stock_movement_type end,
            r.delta, v_new, 'purchase_bill', p_bill,
            left(case when r.delta > 0 then 'Purchase ' else 'Purchase correction ' end || v_no, 300), (select auth.uid()));
  end loop;
end;
$$;
revoke all on function private.sync_purchase_stock(uuid) from public, anon, authenticated;

/**
 * Create or edit a GST purchase invoice or an estimation purchase. All money is computed here.
 * Estimation purchases carry no GST (rates are ignored) and need no invoice number.
 * p: { id?, client_key?, purchase_type: 'gst'|'estimate', receive?: bool, supplier_id?, supplier_name, supplier_gstin?,
 *      supplier_bill_no, bill_date, tax_type: 'intra'|'inter', place_of_supply?, other_charges_paise?,
 *      paid_paise?, payment_mode?, image_path?, notes?,
 *      items: [{ variant_id?, description, hsn?, quantity, unit_cost_paise, discount_paise?, gst_rate }] }
 * unit_cost_paise is the rate BEFORE GST; discount is per line (rupee amount, before GST).
 * Draft: no stock. receive=true (or an already received invoice): stock synced to the lines.
 */
create or replace function public.save_purchase_invoice(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_key uuid := nullif(p ->> 'client_key', '')::uuid;
  v_old record;
  v_item jsonb;
  v_pos integer := 0;
  v_qty integer; v_cost bigint; v_disc bigint; v_rate numeric; v_taxable bigint; v_gst bigint; v_c bigint; v_s bigint; v_i bigint;
  v_sub bigint := 0; v_dis bigint := 0; v_tax bigint := 0; v_cg bigint := 0; v_sg bigint := 0; v_ig bigint := 0;
  v_type text := coalesce(nullif(p ->> 'tax_type', ''), 'intra');
  v_other bigint := coalesce((p ->> 'other_charges_paise')::bigint, 0);
  v_receive boolean := coalesce((p ->> 'receive')::boolean, false);
  v_status text;
  v_kind text := coalesce(nullif(p ->> 'purchase_type', ''), 'gst');
begin
  if not private.is_staff() or not private.can('purchases', case when v_id is null then 'create' else 'edit' end) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_id is not null then
    -- The type never changes after saving.
    select purchase_type into v_kind from public.purchase_bills where id = v_id;
  end if;
  if v_kind not in ('gst', 'estimate') then raise exception 'purchase type must be gst or estimate' using errcode = '22023'; end if;
  if v_type not in ('intra', 'inter') then raise exception 'tax type must be intra or inter' using errcode = '22023'; end if;
  if coalesce(trim(p ->> 'supplier_name'), '') = '' then raise exception 'enter the supplier' using errcode = '22023'; end if;
  if v_kind = 'gst' and coalesce(trim(p ->> 'supplier_bill_no'), '') = '' then raise exception 'enter the supplier invoice number' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then raise exception 'add at least one item' using errcode = '22023'; end if;
  if jsonb_array_length(p -> 'items') > 200 then raise exception 'too many items' using errcode = '22023'; end if;

  -- Double submit of a new invoice: return the one already saved.
  if v_id is null and v_key is not null then
    select id into v_id from public.purchase_bills where client_key = v_key;
    if found then return v_id; end if;
  end if;

  perform set_config('kd.purchase_rpc', 'on', true);
  if v_id is null then
    insert into public.purchase_bills (purchase_type, status, client_key, supplier_name, bill_date, created_by)
    values (v_kind, 'draft', v_key, 'x', current_date, (select auth.uid()))
    returning id into v_id;
    v_status := 'draft';
  else
    select * into v_old from public.purchase_bills where id = v_id for update;
    if not found or v_old.purchase_type not in ('gst', 'estimate') then raise exception 'purchase not found' using errcode = 'P0002'; end if;
    if v_old.status = 'cancelled' then raise exception 'This purchase is cancelled and can''t be edited.' using errcode = '22023'; end if;
    v_kind := v_old.purchase_type; -- the type never changes after saving
    v_status := v_old.status;
  end if;
  if v_receive then v_status := 'received'; end if;

  delete from public.purchase_bill_items where bill_id = v_id;
  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_qty := (v_item ->> 'quantity')::integer;
    v_cost := (v_item ->> 'unit_cost_paise')::bigint;
    v_disc := greatest(coalesce((v_item ->> 'discount_paise')::bigint, 0), 0);
    v_rate := case when v_kind = 'gst' then coalesce((v_item ->> 'gst_rate')::numeric, 0) else 0 end;
    if v_qty is null or v_qty < 1 or v_cost is null or v_cost < 0 then raise exception 'check the quantity and rate of every line' using errcode = '22023'; end if;
    if v_disc > v_qty * v_cost then raise exception 'a discount is larger than its line' using errcode = '22023'; end if;
    v_taxable := v_qty * v_cost - v_disc;
    v_gst := round(v_taxable * v_rate / 100);
    if v_kind = 'estimate' then v_c := 0; v_s := 0; v_i := 0;
    elsif v_type = 'intra' then v_c := v_gst / 2; v_s := v_gst - v_c; v_i := 0; else v_c := 0; v_s := 0; v_i := v_gst; end if;
    v_sub := v_sub + v_taxable; v_dis := v_dis + v_disc; v_tax := v_tax + v_gst; v_cg := v_cg + v_c; v_sg := v_sg + v_s; v_ig := v_ig + v_i;
    insert into public.purchase_bill_items (bill_id, variant_id, description, hsn, quantity, unit_cost_paise, discount_paise, gst_rate,
      line_total_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, position)
    values (v_id, nullif(v_item ->> 'variant_id', '')::uuid, left(trim(coalesce(v_item ->> 'description', 'Item')), 200),
      nullif(left(trim(coalesce(v_item ->> 'hsn', '')), 12), ''), v_qty, v_cost, v_disc, v_rate,
      v_taxable, v_taxable, v_c, v_s, v_i, v_taxable + v_gst, v_pos);
    v_pos := v_pos + 1;
  end loop;

  update public.purchase_bills set
    supplier_id = nullif(p ->> 'supplier_id', '')::uuid,
    supplier_name = left(trim(p ->> 'supplier_name'), 120),
    supplier_gstin = nullif(upper(trim(coalesce(p ->> 'supplier_gstin', ''))), ''),
    supplier_bill_no = nullif(left(trim(coalesce(p ->> 'supplier_bill_no', '')), 60), ''),
    bill_date = coalesce(nullif(p ->> 'bill_date', '')::date, current_date),
    tax_type = case when v_kind = 'gst' then v_type end,
    place_of_supply = nullif(left(trim(coalesce(p ->> 'place_of_supply', '')), 60), ''),
    payment_mode = nullif(p ->> 'payment_mode', ''),
    image_path = nullif(p ->> 'image_path', ''),
    notes = nullif(left(trim(coalesce(p ->> 'notes', '')), 2000), ''),
    paid_paise = greatest(coalesce((p ->> 'paid_paise')::bigint, 0), 0),
    other_charges_paise = v_other,
    subtotal_paise = v_sub, discount_paise = v_dis, tax_paise = v_tax,
    cgst_paise = v_cg, sgst_paise = v_sg, igst_paise = v_ig,
    total_paise = greatest(v_sub + v_tax + v_other, 0),
    status = v_status,
    received_at = case when v_status = 'received' then coalesce(received_at, now()) else null end
  where id = v_id;

  perform private.sync_purchase_stock(v_id);
  perform set_config('kd.purchase_rpc', '', true);
  return v_id;
end;
$$;
revoke all on function public.save_purchase_invoice(jsonb) from public, anon;
grant execute on function public.save_purchase_invoice(jsonb) to authenticated, service_role;

/** Cancel a GST / estimation purchase: kept on record, out of the registers, its stock taken back. */
create or replace function public.cancel_purchase_invoice(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_old record;
begin
  if not private.is_staff() or not private.can('purchases', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'give a reason' using errcode = '22023'; end if;
  select * into v_old from public.purchase_bills where id = p_id for update;
  if not found or v_old.purchase_type not in ('gst', 'estimate') then raise exception 'purchase not found' using errcode = 'P0002'; end if;
  if v_old.status = 'cancelled' then return; end if;
  perform set_config('kd.purchase_rpc', 'on', true);
  update public.purchase_bills set status = 'cancelled', cancelled_at = now(), cancel_reason = left(trim(p_reason), 300) where id = p_id;
  perform private.sync_purchase_stock(p_id);
  perform set_config('kd.purchase_rpc', '', true);
end;
$$;
revoke all on function public.cancel_purchase_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_purchase_invoice(uuid, text) to authenticated, service_role;

-- ================================================================ D. Expenses: GST bill or estimate
alter table public.expenses
  add column if not exists bill_type text not null default 'estimate' check (bill_type in ('estimate', 'gst')),
  add column if not exists supplier_gstin text check (supplier_gstin is null or supplier_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  add column if not exists invoice_no text check (char_length(invoice_no) <= 60),
  add column if not exists gst_rate numeric(4, 2) not null default 0 check (gst_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  add column if not exists tax_type text check (tax_type is null or tax_type in ('intra', 'inter')),
  -- GST inside amount_paise (amount is what was paid, GST included).
  add column if not exists gst_paise bigint not null default 0 check (gst_paise >= 0);
alter table public.expenses drop constraint if exists expenses_gst_le_amount;
alter table public.expenses add constraint expenses_gst_le_amount check (gst_paise <= amount_paise and (bill_type = 'gst' or gst_paise = 0));

select 'migration_0057_ok' as result;
