-- 0064 GST stock kept apart from the website stock (owner, 2026-12-10).
--   A GST purchase now says where its stock goes:
--     'website'  = adds to the website stock as before (and counts as GST stock);
--     'gst_only' = GST stock only: never touches the website stock (small items, shop use).
--   GST stock itself (bought on GST purchases minus sold on issued GST invoices) is
--   computed by public.gst_stock() and is the only stock the GST sale bill offers.
--   Existing purchases stay 'website' (unchanged).
-- Down (manual): drop function public.gst_stock(); restore the three functions from 0057;
--   alter table public.purchase_bills drop column stock_target.

alter table public.purchase_bills
  add column if not exists stock_target text not null default 'website' check (stock_target in ('website', 'gst_only'));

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
      new.supplier_gstin, new.supplier_bill_no, new.bill_date, new.received_at, new.cancelled_at, new.stock_target)
     is distinct from
     (old.purchase_type, old.status, old.subtotal_paise, old.tax_paise, old.total_paise, old.other_charges_paise,
      old.discount_paise, old.cgst_paise, old.sgst_paise, old.igst_paise, old.tax_type, old.supplier_name,
      old.supplier_gstin, old.supplier_bill_no, old.bill_date, old.received_at, old.cancelled_at, old.stock_target) then
    raise exception 'Edit the purchase from its page (stock and totals are kept in step there).' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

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
       where i.bill_id = p_bill and i.variant_id is not null and b.status = 'received' and b.stock_target = 'website'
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
    stock_target = case when v_kind = 'gst' and p ->> 'stock_target' = 'gst_only' then 'gst_only' else 'website' end,
    status = v_status,
    received_at = case when v_status = 'received' then coalesce(received_at, now()) else null end
  where id = v_id;

  perform private.sync_purchase_stock(v_id);
  perform set_config('kd.purchase_rpc', '', true);
  return v_id;
end;
$$;

/** GST stock per item: bought on received GST purchases minus sold on issued GST invoices (matched by item name). */
create or replace function public.gst_stock()
returns table (item_key text, name text, hsn text, gst_rate numeric, bought integer, sold integer, available integer, last_cost_paise bigint, price integer)
language sql
stable
security definer
set search_path = ''
as $$
  with bought as (
    select lower(trim(coalesce(pr.name || case when v.name is not null and v.name <> 'Default' then ' – ' || v.name else '' end, i.description))) k,
           max(coalesce(pr.name || case when v.name is not null and v.name <> 'Default' then ' – ' || v.name else '' end, i.description)) n,
           max(i.hsn) hsn, max(i.gst_rate) rate, sum(i.quantity)::integer q,
           (array_agg(i.unit_cost_paise order by b.bill_date desc, b.created_at desc))[1] cost,
           max(v.price) price
      from public.purchase_bill_items i
      join public.purchase_bills b on b.id = i.bill_id
      left join public.product_variants v on v.id = i.variant_id
      left join public.products pr on pr.id = v.product_id
     where b.purchase_type = 'gst' and b.status = 'received'
     group by 1
  ), sold as (
    select lower(trim(l ->> 'name')) k, sum(coalesce((l ->> 'qty')::numeric, 0))::integer q
      from public.gst_invoices g, jsonb_array_elements(g.lines) l
     where g.status = 'issued'
     group by 1
  )
  select b.k, b.n, b.hsn, b.rate, b.q, coalesce(s.q, 0), b.q - coalesce(s.q, 0), b.cost, b.price
    from bought b left join sold s on s.k = b.k
   where private.is_staff() and (private.can('accounts', 'view') or private.can('purchases', 'view') or private.can('orders', 'view'))
   order by b.n;
$$;
revoke all on function public.gst_stock() from public, anon;
grant execute on function public.gst_stock() to authenticated;

select 'migration_0064_ok' as result, count(*) filter (where stock_target = 'website') as website_bills from public.purchase_bills;
