-- 0062 Counter QR "store mode" (owner, 2026-12-10).
-- Walk-in customers scan a QR at the shop counter and order on the website themselves
-- (instead of a manual bill). Those orders:
--   * are marked orders.channel = 'store' (web orders stay 'web'),
--   * skip the ₹199 COD advance and the COD pincode check (the customer is at the shop).
-- The QR carries a secret key (store_settings 'checkout.store_key', staff-only). The website
-- keeps it in an httpOnly cookie and places the order through place_order_store(p, key);
-- a wrong or old key just places a normal web order.
-- Down (manual): drop function public.place_order_store(jsonb, text);
--   re-run private.cod_order_rules() from 20261210019000; alter table public.orders drop column channel;
--   delete from public.store_settings where key = 'checkout.store_key';

alter table public.orders add column if not exists channel text not null default 'web'
  check (channel in ('web', 'store'));
create index if not exists orders_channel_idx on public.orders (channel, placed_at desc) where channel <> 'web';

insert into public.store_settings (key, value, is_public)
values ('checkout.store_key', to_jsonb(replace(gen_random_uuid()::text, '-', '')), false)
on conflict (key) do nothing;

-- COD rules (runs inside place_order's insert). Store orders: no pincode check, no advance.
create or replace function private.cod_order_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_adv integer;
  v_pre jsonb;
  v_pin text := coalesce(new.shipping_address ->> 'postal_code', '');
begin
  if coalesce(current_setting('kingday.channel', true), '') = 'store' then
    new.channel := 'store';
    return new;
  end if;
  new.channel := 'web';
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

-- place_order for the shop counter: the key must match, otherwise it is a normal web order.
create or replace function public.place_order_store(p jsonb, store_key text)
returns table (order_id uuid, order_number text, grand_total integer, payment_method text, payment_status text, order_status text, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  select s.value #>> '{}' into v_key from public.store_settings s where s.key = 'checkout.store_key';
  if v_key is not null and length(v_key) >= 16 and store_key = v_key then
    perform set_config('kingday.channel', 'store', true);
  end if;
  return query select * from public.place_order(p);
end;
$$;
revoke all on function public.place_order_store(jsonb, text) from public, anon;
grant execute on function public.place_order_store(jsonb, text) to authenticated;

select 'migration_0062_ok' as result;
