-- 0077 Delhivery pickup locations (warehouses registered with Delhivery), chosen on the send form.
-- Server-only (service role); no client policies.
-- Down (manual): drop table public.delhivery_pickups;
begin;
create table if not exists public.delhivery_pickups (
  name text primary key check (char_length(name) between 1 and 80),
  address text not null default '',
  city text not null default '',
  pin text not null check (pin ~ '^\d{6}$'),
  created_at timestamptz not null default now()
);
alter table public.delhivery_pickups enable row level security;
insert into public.delhivery_pickups (name, address, city, pin) values
  ('HAYA GIFT', 'Door No. 10/599, Kozhikode', 'Kozhikode', '673001')
on conflict (name) do nothing;
commit;
