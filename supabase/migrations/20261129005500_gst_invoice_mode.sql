-- GST invoice mode (Admin → Settings → "GST invoice"), saved on each order when it is placed,
-- plus each line's GST rate and HSN code from the product at that moment. Old orders keep
-- gst_invoice = null (their normal KING DAY invoice stays exactly as it was).
-- Down (manual): drop the two triggers/functions, drop orders.gst_invoice,
--   order_items.gst_rate, order_items.hsn_code, delete store_settings 'tax.gst_invoice_enabled'.

alter table public.orders add column if not exists gst_invoice boolean;
alter table public.order_items
  add column if not exists gst_rate numeric(4, 2) check (gst_rate is null or gst_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  add column if not exists hsn_code text check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$');

insert into public.store_settings (key, value, is_public)
values ('tax.gst_invoice_enabled', 'false', false)
on conflict (key) do nothing;

create or replace function private.snapshot_order_gst_mode()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.gst_invoice is null then
    new.gst_invoice := coalesce((select value = 'true'::jsonb from public.store_settings where key = 'tax.gst_invoice_enabled'), false);
  end if;
  return new;
end;
$$;
drop trigger if exists orders_snapshot_gst_mode on public.orders;
create trigger orders_snapshot_gst_mode before insert on public.orders
  for each row execute function private.snapshot_order_gst_mode();

create or replace function private.snapshot_order_item_gst()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.product_id is not null and (new.gst_rate is null or new.hsn_code is null) then
    select coalesce(new.gst_rate, p.gst_rate), coalesce(new.hsn_code, p.hsn_code)
      into new.gst_rate, new.hsn_code
      from public.products p where p.id = new.product_id;
  end if;
  return new;
end;
$$;
drop trigger if exists order_items_snapshot_gst on public.order_items;
create trigger order_items_snapshot_gst before insert on public.order_items
  for each row execute function private.snapshot_order_item_gst();

-- The mode is fixed once the order exists (historical invoices never change).
create or replace function private.freeze_order_gst_mode()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.gst_invoice is distinct from old.gst_invoice and old.gst_invoice is not null then
    new.gst_invoice := old.gst_invoice;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_freeze_gst_mode on public.orders;
create trigger orders_freeze_gst_mode before update on public.orders
  for each row execute function private.freeze_order_gst_mode();
