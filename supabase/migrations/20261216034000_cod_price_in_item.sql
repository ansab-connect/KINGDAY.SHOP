-- 0074 COD price difference goes into the item price, not delivery.
-- Cash on delivery: each order line costs price + products.cod_fee (per unit); the order subtotal includes it
-- and shipping_total is only delivery. Online orders pay the website price. Bills then show the real COD price.
-- Down (manual): re-run 0073 price_order; drop trigger order_items_cod_price on public.order_items;
--   drop function private.order_item_cod_price();
begin;

create or replace function public.price_order(p jsonb)
returns table (subtotal integer, discount_total integer, shipping_total integer, grand_total integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_method text := coalesce(p ->> 'payment_method', 'cod');
  v_sub integer := 0;
  v_disc integer := 0;
  v_ship integer;
  v_flat integer;
  v_free integer;
  v_free_prepaid boolean;
  v_code text := nullif(upper(trim(coalesce(p ->> 'coupon_code', ''))), '');
  c public.coupons;
  v_cdisc integer := 0;
  v_used integer;
  v_all_free boolean;
  v_cod_fee integer;
begin
  if v_method not in ('cod', 'razorpay') then
    raise exception 'Choose a payment method' using errcode = '22023';
  end if;
  select coalesce(sum(v.price * l.quantity), 0)::integer,
         coalesce(sum(round(v.price * l.quantity
                  * (case when v_method = 'razorpay' then pr.prepaid_discount_pct else pr.cod_discount_pct end) / 100)
                  ), 0)::integer,
         coalesce(sum(case when v_method = 'cod' then pr.cod_fee * l.quantity else 0 end), 0)::integer
    into v_sub, v_disc, v_cod_fee
    from (select (e ->> 'variant_id')::uuid as variant_id, sum(least(greatest((e ->> 'quantity')::integer, 0), 50))::integer as quantity
            from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) e group by 1) l
    join public.product_variants v on v.id = l.variant_id and v.is_active
    join public.products pr on pr.id = v.product_id and pr.status = 'active';
  -- 0074: the COD difference is part of the item price (subtotal), not a delivery charge.
  v_sub := v_sub + greatest(coalesce(v_cod_fee, 0), 0);
  v_disc := least(v_disc, v_sub);

  perform set_config('kingday.coupon', '', true);
  if v_code is not null then
    select * into c from public.coupons where code = v_code;
    if c.id is null or not c.is_active then
      raise exception 'Coupon % is not valid', v_code using errcode = '22023';
    end if;
    if c.starts_at is not null and now() < c.starts_at then
      raise exception 'Coupon % is not active yet', v_code using errcode = '22023';
    end if;
    if c.expires_at is not null and now() > c.expires_at then
      raise exception 'Coupon % has expired', v_code using errcode = '22023';
    end if;
    if c.usage_limit is not null and c.used_count >= c.usage_limit then
      raise exception 'Coupon % has been fully used', v_code using errcode = '22023';
    end if;
    if v_sub < c.min_order_value then
      raise exception 'Coupon % needs an order of at least ₹%', v_code, to_char(c.min_order_value / 100.0, 'FM999999990') using errcode = '22023';
    end if;
    if c.per_customer_limit is not null and auth.uid() is not null then
      select count(*) into v_used from public.orders o
       where o.user_id = auth.uid() and o.coupon_code = v_code and o.status <> 'cancelled';
      if v_used >= c.per_customer_limit then
        raise exception 'You have already used coupon %', v_code using errcode = '22023';
      end if;
    end if;
    v_cdisc := case when c.type = 'percentage' then round((v_sub - v_disc) * c.value / 100.0)::integer else c.value end;
    if c.max_discount is not null then v_cdisc := least(v_cdisc, c.max_discount); end if;
    v_cdisc := greatest(least(v_cdisc, v_sub - v_disc), 0);
    v_disc := v_disc + v_cdisc;
    perform set_config('kingday.coupon', v_code, true);
  end if;

  select (value #>> '{}')::integer into v_flat from public.store_settings where key = 'shipping.flat_rate';
  select nullif(value #>> '{}', 'null')::integer into v_free from public.store_settings where key = 'shipping.free_shipping_threshold';
  select (value #>> '{}')::boolean into v_free_prepaid from public.store_settings where key = 'checkout.free_shipping_prepaid';
  -- Every item from a "free delivery" category (or one under it): no delivery charge.
  select bool_and(private.product_free_delivery(v.product_id)) into v_all_free
    from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) e
    join public.product_variants v on v.id = (e ->> 'variant_id')::uuid;
  v_ship := case
    when coalesce(v_all_free, false) then 0
    when v_method = 'razorpay' and coalesce(v_free_prepaid, false) then 0
    when v_free is not null and v_sub >= v_free then 0
    else coalesce(v_flat, 0) end;
  return query select v_sub, v_disc, v_ship, v_sub - v_disc + v_ship;
end;
$$;
revoke all on function public.price_order(jsonb) from public;
grant execute on function public.price_order(jsonb) to anon, authenticated;

-- New COD order lines: unit price = variant price + the product's COD difference.
create or replace function private.order_item_cod_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fee integer;
begin
  if exists (select 1 from public.orders o where o.id = new.order_id and o.payment_method = 'cod' and o.placed_at > now() - interval '10 minutes')
     and new.unit_price = (select v.price from public.product_variants v where v.id = new.variant_id) then
    select coalesce(p.cod_fee, 0) into v_fee from public.products p where p.id = new.product_id;
    if v_fee > 0 then
      new.unit_price := new.unit_price + v_fee;
      new.line_total := new.line_total + v_fee * new.quantity;
      new.mrp := greatest(coalesce(new.mrp, 0), new.unit_price);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.order_item_cod_price() from public;
drop trigger if exists order_items_cod_price on public.order_items;
create trigger order_items_cod_price before insert on public.order_items
  for each row execute function private.order_item_cod_price();

-- A COD order whose products need no advance goes back from 'pending' to 'new' right after it is placed.
create or replace function private.order_transition_allowed(from_s public.order_status, to_s public.order_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case from_s
    when 'new'        then to_s in ('pending', 'confirmed', 'cancelled')
    when 'pending'    then to_s in ('new', 'confirmed', 'cancelled')
    when 'confirmed'  then to_s in ('processing', 'packed', 'cancelled')
    when 'processing' then to_s in ('packed', 'cancelled')
    when 'packed'     then to_s in ('shipped', 'cancelled')
    when 'shipped'    then to_s in ('delivered', 'returned')
    when 'delivered'  then to_s in ('returned')
    when 'returned'   then to_s in ('refunded')
    when 'cancelled'  then to_s in ('refunded')
    else false
  end
$$;

-- Repair: COD orders left 'pending' with an advance that was never asked for (product advance 0, no online payment).
update public.orders o set cod_advance = 0, status = 'new'
 where o.payment_method = 'cod' and o.status = 'pending' and o.cod_advance > 0
   and not exists (select 1 from public.payments pa where pa.order_id = o.id and pa.provider = 'razorpay')
   and exists (select 1 from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id and p.cod_advance_amount = 0)
   and not exists (select 1 from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id and coalesce(p.cod_advance_amount, 1) > 0);

commit;
select 'migration_0074_ok' as result;
