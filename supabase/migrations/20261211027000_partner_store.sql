-- 0068 Partner Store: affiliates become "partners" with their own sign-in (mobile + password),
-- a choice of what earns them commission (whole website / chosen categories / chosen products),
-- and a partner price per product shown in their portal. UPDATE ONLY: existing affiliates keep
-- earning on the whole website exactly as before.
-- Down (manual): drop the two policies; alter table public.affiliates drop column user_id, drop column earn_on;
--   alter table public.products drop column partner_price; re-run 20261208010000_affiliates.sql's affiliate_on_item.

alter table public.affiliates add column if not exists user_id uuid unique references auth.users (id) on delete set null;
alter table public.affiliates add column if not exists earn_on text not null default 'all' check (earn_on in ('all', 'category', 'product'));
alter table public.products add column if not exists partner_price integer check (partner_price is null or partner_price >= 0);
comment on column public.products.partner_price is 'Price for Partner Store partners (paise), shown in their portal. Null = not set.';

-- A partner reads only their own row and their own commissions.
drop policy if exists "affiliates: partner self" on public.affiliates;
create policy "affiliates: partner self" on public.affiliates for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "affiliate_commissions: partner self" on public.affiliate_commissions;
create policy "affiliate_commissions: partner self" on public.affiliate_commissions for select to authenticated
  using (affiliate_id in (select a.id from public.affiliates a where a.user_id = (select auth.uid())));
drop policy if exists "affiliate_rates: partner self" on public.affiliate_rates;
create policy "affiliate_rates: partner self" on public.affiliate_rates for select to authenticated
  using (affiliate_id is null or affiliate_id in (select a.id from public.affiliates a where a.user_id = (select auth.uid())));

-- Commission per order line. earn_on = 'all': as before (product > category > default %).
-- 'category' / 'product': only lines matching one of the partner's (or all partners') rules of that type earn.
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
  v_earn text;
  v_cat uuid;
  v_parent uuid;
  v_pct numeric;
begin
  select o.user_id into v_user from public.orders o where o.id = new.order_id;
  if v_user is null then return new; end if;
  select v.affiliate_id, a.default_percent, a.earn_on into v_aff, v_default, v_earn
    from public.affiliate_visits v join public.affiliates a on a.id = v.affiliate_id and a.is_active
    where v.user_id = v_user and v.at > now() - interval '30 days';
  if v_aff is null then return new; end if;
  -- A partner's own purchases earn nothing.
  if exists (select 1 from public.affiliates a where a.id = v_aff and a.user_id = v_user) then return new; end if;
  select p.category_id, c.parent_id into v_cat, v_parent
    from public.products p left join public.categories c on c.id = p.category_id where p.id = new.product_id;
  select r.percent into v_pct from public.affiliate_rates r
    where (r.affiliate_id = v_aff or r.affiliate_id is null)
      and ((r.scope = 'product' and r.ref_id = new.product_id and v_earn in ('all', 'product'))
        or (r.scope = 'category' and r.ref_id in (v_cat, v_parent) and v_earn in ('all', 'category')))
    order by (r.scope = 'product') desc, (r.ref_id = v_cat) desc, (r.affiliate_id is not null) desc
    limit 1;
  if v_earn = 'all' then v_pct := coalesce(v_pct, v_default); end if;
  if coalesce(v_pct, 0) > 0 then
    insert into public.affiliate_commissions (affiliate_id, order_id, order_item_id, product_name, base, percent, commission)
    values (v_aff, new.order_id, new.id, new.product_name, new.line_total, v_pct, round(new.line_total * v_pct / 100))
    on conflict (order_item_id) do nothing;
  end if;
  return new;
end;
$$;

select 'migration_0068_ok' as result;
