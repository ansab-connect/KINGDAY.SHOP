-- KING DAY — affiliate marketing. An affiliate shares any kingday.in link with ?ref=CODE.
-- The visitor's account is tied to that affiliate for 30 days; every website order item then
-- earns a commission: product rate > category rate > the affiliate's default %.
-- Storage stays tiny: one row per affiliate, one row per referred customer, one per order line.

create table if not exists public.affiliates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  name text not null check (char_length(name) between 2 and 80),
  phone text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  upi_id text check (upi_id is null or char_length(upi_id) <= 100),
  default_percent numeric(5,2) not null default 5 check (default_percent between 0 and 50),
  clicks integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Commission rules for all affiliates (affiliate_id null) or one affiliate.
create table if not exists public.affiliate_rates (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid references public.affiliates (id) on delete cascade,
  scope text not null check (scope in ('category', 'product')),
  ref_id uuid not null,
  percent numeric(5,2) not null check (percent between 0 and 50),
  unique nulls not distinct (affiliate_id, scope, ref_id)
);

-- Latest affiliate per customer account (one row per customer).
create table if not exists public.affiliate_visits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  at timestamptz not null default now()
);

create table if not exists public.affiliate_commissions (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  order_item_id uuid not null unique references public.order_items (id) on delete cascade,
  product_name text not null,
  base integer not null,
  percent numeric(5,2) not null,
  commission integer not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'cancelled')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists affiliate_commissions_aff_idx on public.affiliate_commissions (affiliate_id, created_at desc);

alter table public.affiliates enable row level security;
alter table public.affiliate_rates enable row level security;
alter table public.affiliate_visits enable row level security;
alter table public.affiliate_commissions enable row level security;
create policy "affiliates: staff" on public.affiliates for all to authenticated
  using ((select private.can('coupons', 'view'))) with check ((select private.can('coupons', 'edit')));
create policy "affiliate_rates: staff" on public.affiliate_rates for all to authenticated
  using ((select private.can('coupons', 'view'))) with check ((select private.can('coupons', 'edit')));
create policy "affiliate_commissions: staff" on public.affiliate_commissions for all to authenticated
  using ((select private.can('coupons', 'view'))) with check ((select private.can('coupons', 'edit')));

-- Called from the storefront: counts a click and ties a signed-in customer to the affiliate.
create or replace function public.affiliate_track(p_code text, p_click boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_aff uuid;
begin
  select id into v_aff from public.affiliates where code = upper(left(coalesce(p_code, ''), 20)) and is_active;
  if v_aff is null then return; end if;
  if p_click then update public.affiliates set clicks = clicks + 1 where id = v_aff; end if;
  if auth.uid() is not null then
    insert into public.affiliate_visits (user_id, affiliate_id, at) values (auth.uid(), v_aff, now())
    on conflict (user_id) do update set affiliate_id = excluded.affiliate_id, at = now();
  end if;
end;
$$;
revoke all on function public.affiliate_track(text, boolean) from public;
grant execute on function public.affiliate_track(text, boolean) to anon, authenticated;

-- Commission per order line, right when the order is placed.
create or replace function private.affiliate_on_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_aff uuid;
  v_default numeric;
  v_cat uuid;
  v_parent uuid;
  v_pct numeric;
begin
  select o.user_id into v_user from public.orders o where o.id = new.order_id;
  if v_user is null then return new; end if;
  select v.affiliate_id, a.default_percent into v_aff, v_default
    from public.affiliate_visits v join public.affiliates a on a.id = v.affiliate_id and a.is_active
    where v.user_id = v_user and v.at > now() - interval '30 days';
  if v_aff is null then return new; end if;
  select p.category_id, c.parent_id into v_cat, v_parent
    from public.products p left join public.categories c on c.id = p.category_id where p.id = new.product_id;
  -- Most specific rule wins: this affiliate's product > all affiliates' product > category > parent category > default.
  select r.percent into v_pct from public.affiliate_rates r
    where (r.affiliate_id = v_aff or r.affiliate_id is null)
      and ((r.scope = 'product' and r.ref_id = new.product_id) or (r.scope = 'category' and r.ref_id in (v_cat, v_parent)))
    order by (r.scope = 'product') desc, (r.ref_id = v_cat) desc, (r.affiliate_id is not null) desc
    limit 1;
  v_pct := coalesce(v_pct, v_default);
  if v_pct > 0 then
    insert into public.affiliate_commissions (affiliate_id, order_id, order_item_id, product_name, base, percent, commission)
    values (v_aff, new.order_id, new.id, new.product_name, new.line_total, v_pct, round(new.line_total * v_pct / 100))
    on conflict (order_item_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists order_items_affiliate on public.order_items;
create trigger order_items_affiliate after insert on public.order_items
  for each row execute function private.affiliate_on_item();

-- Cancelled / returned / refunded orders earn nothing.
create or replace function private.affiliate_on_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status::text in ('cancelled', 'returned', 'refunded') then
    update public.affiliate_commissions set status = 'cancelled' where order_id = new.id and status <> 'paid';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_affiliate on public.orders;
create trigger orders_affiliate after update of status on public.orders
  for each row when (old.status is distinct from new.status) execute function private.affiliate_on_order();
