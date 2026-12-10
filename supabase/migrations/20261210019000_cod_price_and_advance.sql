-- 0060 COD price model + ₹199 COD advance + COD pincode zones (owner, 2026-12-10).
-- 1. Product price = cash-on-delivery price. products.cod_fee now means "online payment saving"
--    per unit (paise): prepaid price = price - cod_fee. Existing prices are moved over so nothing
--    a customer pays changes: price += cod_fee (and MRP raised if needed).
-- 2. Cash on delivery: the customer pays an advance online (checkout.cod_advance, paise; 0 = off),
--    the rest on delivery. Until the advance is paid the order stays 'pending' and expires in 30 min.
-- 3. COD only for pincodes starting with checkout.cod_pincode_prefixes (empty list = everywhere).
-- Down (manual): price -= cod_fee; drop column orders.cod_advance; re-run 0059 functions.

alter table public.orders add column if not exists cod_advance integer not null default 0 check (cod_advance >= 0);

update public.product_variants v set price = v.price + p.cod_fee, mrp = greatest(v.mrp, v.price + p.cod_fee)
  from public.products p where p.id = v.product_id and p.cod_fee > 0;
comment on column public.products.cod_fee is 'Online payment saving per unit (paise): prepaid price = price - this. 0 = none.';

insert into public.store_settings (key, value, is_public) values
  ('checkout.cod_advance', '19900'::jsonb, true),
  ('checkout.cod_pincode_prefixes', '["67","68","69","60","61","62","63","64","56","57","58","59"]'::jsonb, true)
on conflict (key) do nothing;

-- COD orders: pincode zone check + advance (runs inside place_order's insert).
create or replace function private.cod_order_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_adv integer;
  v_pre jsonb;
  v_pin text := coalesce(new.shipping_address ->> 'postal_code', '');
begin
  if new.payment_method <> 'cod' then return new; end if;
  select value into v_pre from public.store_settings where key = 'checkout.cod_pincode_prefixes';
  if jsonb_typeof(v_pre) = 'array' and jsonb_array_length(v_pre) > 0
     and not exists (select 1 from jsonb_array_elements_text(v_pre) x where v_pin like x || '%') then
    raise exception 'Cash on delivery is not available for pincode %. Please pay online.', v_pin using errcode = '22023';
  end if;
  select nullif(value #>> '{}', 'null')::integer into v_adv from public.store_settings where key = 'checkout.cod_advance';
  if coalesce(v_adv, 0) > 0 then
    new.cod_advance := least(v_adv, new.grand_total);
    new.status := 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_cod_rules on public.orders;
create trigger orders_cod_rules before insert on public.orders for each row execute function private.cod_order_rules();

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
                  + case when v_method = 'razorpay' then least(pr.cod_fee, v.price) * l.quantity else 0 end), 0)::integer
    into v_sub, v_disc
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
  return query select v_sub, v_disc, v_ship, v_sub - v_disc + v_ship;
end;
$$;
revoke all on function public.price_order(jsonb) from public;
grant execute on function public.price_order(jsonb) to anon, authenticated;

create or replace function private.expire_unpaid_orders(p_user uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  -- Cancelling releases the stock reservation (orders_stock_sync trigger).
  with stale as (
    select o.id from public.orders o
     where (o.payment_method = 'razorpay' or (o.payment_method = 'cod' and o.cod_advance > 0))
       and o.status = 'pending'
       and o.payment_status in ('pending', 'failed')
       and o.placed_at < now() - interval '30 minutes'
       and (p_user is null or o.user_id = p_user)
     for update skip locked
  )
  update public.orders o set status = 'cancelled', internal_note = coalesce(o.internal_note || E'\n', '') || 'Online payment (or COD advance) not completed within 30 minutes.'
    from stale where o.id = stale.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.attach_razorpay_order(p_order_id uuid, p_provider_order_id text, p_amount integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_id uuid;
begin
  if not private.is_service_role() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_provider_order_id !~ '^order_[A-Za-z0-9]{6,40}$' then
    raise exception 'invalid Razorpay order id' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if not (v_order.payment_method = 'razorpay' or v_order.cod_advance > 0) or v_order.status <> 'pending' or v_order.payment_status not in ('pending', 'failed') then
    raise exception 'This order can no longer be paid online' using errcode = '22023';
  end if;
  if p_amount <> (case when v_order.payment_method = 'cod' then v_order.cod_advance else v_order.grand_total end) then
    raise exception 'amount mismatch' using errcode = '22023';
  end if;
  insert into public.payments (order_id, provider, provider_order_id, amount, status)
  values (p_order_id, 'razorpay', p_provider_order_id, p_amount, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.attach_razorpay_order(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.attach_razorpay_order(uuid, text, integer) to service_role;

create or replace function public.record_razorpay_payment(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_order public.orders;
  v_status text := p ->> 'status';
  v_payment_id text := p ->> 'provider_payment_id';
  v_amount integer := (p ->> 'amount')::integer;
begin
  if not private.is_service_role() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_status not in ('captured', 'authorized', 'failed') then
    return 'ignored';
  end if;
  if v_payment_id is null or v_payment_id !~ '^pay_[A-Za-z0-9]{6,40}$' then
    raise exception 'invalid Razorpay payment id' using errcode = '22023';
  end if;

  -- One payment attempt row per Razorpay order; the lock serialises checkout + webhook.
  select * into v_pay from public.payments where provider = 'razorpay' and provider_order_id = p ->> 'provider_order_id' for update;
  if not found then
    return 'unknown_order';
  end if;
  select * into v_order from public.orders where id = v_pay.order_id for update;

  if v_pay.status = 'paid' then
    if v_pay.provider_payment_id = v_payment_id then
      return 'already_paid';
    end if;
    -- A second successful payment for the same Razorpay order: flag it for a refund.
    if v_status = 'captured' then
      perform private.notify(m, 'Duplicate payment on ' || v_order.order_number,
        'Payment ' || v_payment_id || ' arrived after the order was already paid. Refund it from the Razorpay dashboard.', '/admin/orders/' || v_order.id)
        from private.module_manager_ids('orders', 'edit') m;
      return 'duplicate';
    end if;
    return 'already_paid';
  end if;

  if v_status = 'failed' then
    update public.payments
       set status = 'failed', provider_payment_id = coalesce(provider_payment_id, v_payment_id),
           failure_reason = left(coalesce(p ->> 'error', 'Payment failed'), 300),
           method_detail = left(p ->> 'method', 60), raw_event = p -> 'event'
     where id = v_pay.id;
    if v_order.payment_status not in ('paid', 'authorized') then
      update public.orders set payment_status = 'failed' where id = v_order.id;
    end if;
    return 'failed';
  end if;

  if v_amount is distinct from v_pay.amount or v_pay.amount <> (case when v_order.payment_method = 'cod' then v_order.cod_advance else v_order.grand_total end) then
    update public.payments set failure_reason = 'Amount mismatch: received ' || coalesce(v_amount::text, '?'), raw_event = p -> 'event' where id = v_pay.id;
    perform private.notify(m, 'Payment amount mismatch on ' || v_order.order_number,
      'Check payment ' || v_payment_id || ' in the Razorpay dashboard before shipping.', '/admin/orders/' || v_order.id)
      from private.module_manager_ids('orders', 'edit') m;
    return 'amount_mismatch';
  end if;

  -- Another attempt for the same order was already paid: this one is a duplicate charge.
  if v_status = 'captured' and exists (select 1 from public.payments x where x.order_id = v_order.id and x.id <> v_pay.id and x.status = 'paid') then
    update public.payments set status = 'paid', provider_payment_id = v_payment_id, signature_verified = true,
           method_detail = left(p ->> 'method', 60), failure_reason = 'Duplicate charge: refund required', raw_event = p -> 'event'
     where id = v_pay.id;
    perform private.notify(m, 'Duplicate payment on ' || v_order.order_number,
      'The customer paid twice. Refund payment ' || v_payment_id || ' from the Razorpay dashboard.', '/admin/orders/' || v_order.id)
      from private.module_manager_ids('orders', 'edit') m;
    return 'duplicate';
  end if;

  if v_status = 'authorized' then
    update public.payments set status = 'authorized', provider_payment_id = v_payment_id, signature_verified = true,
           method_detail = left(p ->> 'method', 60), raw_event = p -> 'event'
     where id = v_pay.id;
    update public.orders set payment_status = 'authorized' where id = v_order.id and payment_status <> 'paid';
    return 'authorized';
  end if;

  -- captured
  update public.payments set status = 'paid', provider_payment_id = v_payment_id, signature_verified = true,
         method_detail = left(p ->> 'method', 60), failure_reason = null, raw_event = p -> 'event'
   where id = v_pay.id;
  -- COD advance: balance still due on delivery, so the order stays unpaid.
  update public.orders set payment_status = 'paid' where id = v_order.id and payment_method = 'razorpay';

  if v_order.status in ('new', 'pending') then
    update public.orders set status = 'confirmed' where id = v_order.id;
    perform private.notify(v_order.user_id, 'Payment received for ' || v_order.order_number,
      'Thank you! Your order is confirmed. We will update you when it ships.', '/account/orders');
    perform private.notify(m, 'New paid order ' || v_order.order_number,
      coalesce(v_order.shipping_address ->> 'full_name', v_order.customer_name) || ' · ' || coalesce(v_order.shipping_address ->> 'city', '') || case when v_order.payment_method = 'cod' then ' · COD advance paid, collect ₹' || to_char((v_order.grand_total - v_order.cod_advance) / 100.0, 'FM999999990') else ' · paid online' end,
      '/admin/orders/' || v_order.id)
      from private.module_manager_ids('orders', 'edit') m;
  else
    -- Paid after the order expired or was cancelled: staff must restore or refund.
    perform private.notify(m, 'Payment received for ' || v_order.status::text || ' order ' || v_order.order_number,
      'Refund it from the Razorpay dashboard, or contact the customer.', '/admin/orders/' || v_order.id)
      from private.module_manager_ids('orders', 'edit') m;
  end if;
  return 'paid';
end;
$$;
revoke all on function public.record_razorpay_payment(jsonb) from public, anon, authenticated;
grant execute on function public.record_razorpay_payment(jsonb) to service_role;
select 'migration_0060_ok' as result;
