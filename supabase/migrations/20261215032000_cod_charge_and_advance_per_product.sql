-- 0073 COD per product: website price = online price; COD adds the product's COD charge (cod_fee, per unit; 0 = none).
-- Per-product COD advance amount (paise): null = store default, 0 = no advance, >0 = paid online to confirm a COD order.
-- Prices with an old "online saving" move back so customers pay exactly the same as before: price -= cod_fee.
-- Down (manual): price += cod_fee; re-run 0062 price_order; alter table public.products drop column cod_advance_amount;
update public.product_variants v set price = v.price - p.cod_fee
  from public.products p where p.id = v.product_id and p.cod_fee > 0 and v.price > p.cod_fee
  and not exists (select 1 from information_schema.columns where table_name = 'products' and column_name = 'cod_advance_amount');
comment on column public.products.cod_fee is 'COD charge per unit (paise) added for cash on delivery; 0 = none. Website price = online price.';
alter table public.products add column if not exists cod_advance_amount integer check (cod_advance_amount is null or cod_advance_amount between 0 and 10000000);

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
  -- COD charge (per unit, cash on delivery only), shown with delivery.
  v_ship := v_ship + greatest(coalesce(v_cod_fee, 0), 0);
  return query select v_sub, v_disc, v_ship, v_sub - v_disc + v_ship;
end;
$$;
revoke all on function public.price_order(jsonb) from public;
grant execute on function public.price_order(jsonb) to anon, authenticated;
select 'migration_0073_ok' as result;
