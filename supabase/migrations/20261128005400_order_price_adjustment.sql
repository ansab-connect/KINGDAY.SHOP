-- After-sale price change (extra discount, damage): lowers the order's real total at any
-- status except cancelled, so the customer bill, GST bill and accounts all follow it.
-- A negative amount undoes an earlier reduction. Every change is logged with its reason.
create or replace function public.adjust_order_price(p_order uuid, p_amount integer, p_kind text, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  v_disc integer;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 250), '');
begin
  if not private.can('orders', 'edit') then
    raise exception 'You don''t have permission to edit orders' using errcode = '42501';
  end if;
  if p_kind not in ('discount', 'damage', 'other') or coalesce(p_amount, 0) = 0 then
    raise exception 'Enter the amount and choose a reason' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Write a short reason' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled' using errcode = '22023'; end if;
  v_disc := o.discount_total + p_amount;
  if v_disc < 0 or v_disc > o.subtotal then
    raise exception 'The price can go down to ₹0 at most and back up to the original price' using errcode = '22023';
  end if;
  update public.orders set discount_total = v_disc, grand_total = subtotal - v_disc + shipping_total + tax_total where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (p_order, o.status, o.status,
          case when p_amount > 0 then 'Price reduced ' else 'Price reduction undone ' end
          || '₹' || to_char(abs(p_amount) / 100.0, 'FM99999990.00') || ' (' || p_kind || '): ' || v_reason, auth.uid());
  return o.subtotal - v_disc + o.shipping_total + o.tax_total;
end;
$$;
revoke all on function public.adjust_order_price(uuid, integer, text, text) from public, anon;
grant execute on function public.adjust_order_price(uuid, integer, text, text) to authenticated;
