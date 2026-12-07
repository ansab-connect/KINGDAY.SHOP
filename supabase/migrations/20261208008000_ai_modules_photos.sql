-- KING DAY — AI Training: custom modules (staff create their own) + photos on knowledge entries.

create table if not exists public.ai_modules (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name text not null check (char_length(name) between 2 and 60),
  description text not null default '' check (char_length(description) <= 500),
  -- Comma-separated words; a customer message containing one of them uses this module's knowledge.
  keywords text not null default '' check (char_length(keywords) <= 1000),
  sort integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_modules_updated_at before update on public.ai_modules
  for each row execute function private.set_updated_at();
alter table public.ai_modules enable row level security;

insert into public.ai_modules (key, name, description, keywords, sort) values
  ('general', 'General (whole shop)', 'Shop info used for every customer', '', 1),
  ('jeep_car', 'Jeep / Car', 'Kids electric jeeps and cars', 'jeep, car, thar, ജീപ്പ്, കാർ', 10),
  ('scooter', 'Scooter / Vespa', 'Kids scooters and Vespa', 'scooter, vespa, സ്കൂട്ടർ', 20),
  ('bike', 'Bike', 'Kids electric bikes', 'bike, ബൈക്ക്', 30),
  ('toys', 'Toys', 'Small toys', 'toy, toys, ടോയ്', 40),
  ('cycles', 'Cycles', 'Kids and adult cycles', 'cycle, bicycle, സൈക്കിൾ', 50),
  ('orders', 'Orders & Delivery', 'How orders, payment and delivery work', 'order, buy, payment, upi, delivery, address, cod, ഓർഡർ, ഡെലിവറി', 60)
on conflict (key) do nothing;

-- Modules are now a table, not a fixed list.
alter table public.ai_knowledge drop constraint if exists ai_knowledge_module_check;
alter table public.ai_knowledge add column if not exists images text[] not null default '{}';

-- Public bucket for training photos (sent to customers on WhatsApp).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ai-training', 'ai-training', true, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;
