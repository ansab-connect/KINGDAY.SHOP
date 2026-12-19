-- Delete the LAST GST invoice (e.g. a mistake or trial) and give its number back,
-- so MBT KD numbers stay sequential with no gap. Older invoices can still only be cancelled.
create or replace function private.guard_gst_invoice()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rpc boolean := coalesce(current_setting('kd.gst_invoice_rpc', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' and coalesce(current_setting('kd.gst_invoice_rpc', true), '') <> 'delete_last' then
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

create or replace function public.delete_last_gst_invoice(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.document_counters%rowtype;
  v_last text;
  v_num text;
begin
  if not private.can('accounts', 'edit') and not private.can('orders', 'edit') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select * into c from private.document_counters where key = 'gst_invoice' for update;
  v_last := c.prefix || lpad((c.next_value - 1)::text, c.pad, '0');
  select invoice_number into v_num from public.gst_invoices where id = p_id and status in ('issued', 'cancelled');
  if v_num is null then
    raise exception 'Invoice not found.' using errcode = '22023';
  end if;
  if v_num <> v_last then
    raise exception 'Only the last GST invoice (%) can be deleted. Cancel older ones.', v_last using errcode = '22023';
  end if;
  perform set_config('kd.gst_invoice_rpc', 'delete_last', true);
  delete from public.gst_invoices where id = p_id;
  perform set_config('kd.gst_invoice_rpc', '', true);
  update private.document_counters set next_value = next_value - 1 where key = 'gst_invoice';
  return v_num;
end;
$$;
revoke all on function public.delete_last_gst_invoice(uuid) from public, anon;
grant execute on function public.delete_last_gst_invoice(uuid) to authenticated;
select 'migration_0075_ok';
