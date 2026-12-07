-- KING DAY — WhatsApp AI orders: small items (under the AI order limit) are ordered on WhatsApp
-- and paid by UPI QR. Staff verify the payment screenshot and mark the order paid.

create sequence if not exists public.wa_order_number_seq start 1001;

create table if not exists public.wa_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('WA' || lpad(nextval('public.wa_order_number_seq')::text, 5, '0')),
  contact_id uuid not null references public.wa_contacts (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  quantity integer not null default 1 check (quantity between 1 and 20),
  unit_price integer not null check (unit_price > 0),
  shipping integer not null default 0 check (shipping >= 0),
  total integer not null check (total > 0),
  customer_name text,
  phone text not null,
  address text,
  pincode text,
  -- details = waiting for name/address; payment = QR sent; verify = screenshot received;
  -- paid = staff confirmed; cancelled.
  status text not null default 'details' check (status in ('details', 'payment', 'verify', 'paid', 'cancelled')),
  screenshot_media_id text,
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wa_orders_contact_idx on public.wa_orders (contact_id, created_at desc);
create index if not exists wa_orders_status_idx on public.wa_orders (status, created_at desc);
create trigger wa_orders_updated_at before update on public.wa_orders
  for each row execute function private.set_updated_at();

-- Server (service role) only, like the other wa_* tables.
alter table public.wa_orders enable row level security;
