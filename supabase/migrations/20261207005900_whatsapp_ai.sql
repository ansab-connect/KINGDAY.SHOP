-- 0059 KING DAY AI WhatsApp & sales management.
-- Adds the "whatsapp" permission module (AI MANAGEMENT section) and only the tables that do not
-- exist yet: WhatsApp contacts (= lead profiles, linked to an existing customer by phone),
-- messages (also holds internal notes), AI knowledge + its version history, message templates,
-- a small job queue (background work), daily AI usage totals and AI system logs.
-- Products, customers, carts and orders are read from the existing tables; nothing is copied.
-- Settings live in public.store_settings under "ai.*" keys (not public).
-- Down (manual): drop the tables/functions below, restore private.permission_modules() from 0040.

begin;

-- ================================================================ Permission module
create or replace function private.permission_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'overview', 'products', 'categories', 'brands', 'inventory', 'orders', 'customers', 'coupons',
    'analytics', 'reports', 'service', 'staff', 'attendance', 'payroll', 'users', 'audit', 'settings',
    'cms', 'backup', 'spare_parts', 'billing', 'password_resets', 'purchases', 'expenses',
    'best_fit', 'accounts', 'whatsapp'
  ]
$$;

insert into public.role_permissions (role, module, actions) values
  ('admin', 'whatsapp', '{view,create,edit,delete,approve,export}')
on conflict do nothing;

-- ================================================================ Contacts / leads
-- One row per WhatsApp number. wa_id = digits with country code (e.g. 919846858479).
create table public.wa_contacts (
  id uuid primary key default gen_random_uuid(),
  wa_id text not null unique check (wa_id ~ '^[0-9]{8,15}$'),
  -- Existing website/billing customer with the same mobile, when there is one.
  user_id uuid references auth.users (id) on delete set null,
  name text check (char_length(name) <= 120),
  profile_name text check (char_length(profile_name) <= 120),
  location text check (char_length(location) <= 160),
  language text not null default 'en' check (language in ('en', 'ml', 'manglish')),
  stage text not null default 'new' check (stage in ('new', 'interested', 'hot', 'ready', 'converted', 'lost', 'follow_up')),
  score integer not null default 0 check (score between 0 and 100),
  -- Staff locked the score/stage by hand: the AI stops changing them.
  score_locked boolean not null default false,
  ai_mode text not null default 'ai' check (ai_mode in ('ai', 'manual', 'paused')),
  assigned_to uuid references auth.users (id) on delete set null,
  -- Lead signals collected over the whole conversation (intent, budget, questions…).
  signals jsonb not null default '{}'::jsonb check (jsonb_typeof(signals) = 'object'),
  -- Products the customer showed interest in: {product_id: {price, in_stock, at}}.
  interests jsonb not null default '{}'::jsonb check (jsonb_typeof(interests) = 'object'),
  questions text[] not null default '{}',
  summary text check (char_length(summary) <= 2000),
  intent text check (char_length(intent) <= 40),
  first_contact_at timestamptz not null default now(),
  last_contact_at timestamptz not null default now(),
  -- Last customer message: WhatsApp allows free-form replies for 24 h after it.
  last_inbound_at timestamptz,
  message_count integer not null default 0,
  visit_count integer not null default 1,
  opted_in boolean not null default true,
  opted_out_at timestamptz,
  follow_up_at timestamptz,
  follow_up_note text check (char_length(follow_up_note) <= 500),
  last_reported_stage text,
  last_reported_at timestamptz,
  sale_amount integer check (sale_amount is null or sale_amount >= 0),
  sale_note text check (char_length(sale_note) <= 1000),
  order_id uuid references public.orders (id) on delete set null,
  converted_at timestamptz,
  lost_reason text check (char_length(lost_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wa_contacts_stage_idx on public.wa_contacts (stage, last_contact_at desc);
create index wa_contacts_last_idx on public.wa_contacts (last_contact_at desc);
create index wa_contacts_follow_idx on public.wa_contacts (follow_up_at) where follow_up_at is not null;
create index wa_contacts_user_idx on public.wa_contacts (user_id) where user_id is not null;
create index wa_contacts_assigned_idx on public.wa_contacts (assigned_to) where assigned_to is not null;
create trigger wa_contacts_updated_at before update on public.wa_contacts
  for each row execute function private.set_updated_at();

-- ================================================================ Messages (+ internal notes)
create table public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.wa_contacts (id) on delete cascade,
  direction text not null check (direction in ('in', 'out', 'note')),
  sender text not null check (sender in ('customer', 'ai', 'staff', 'system', 'automation')),
  kind text not null default 'text' check (kind in ('text', 'image', 'audio', 'video', 'document', 'template', 'product', 'location', 'interactive', 'other')),
  body text check (char_length(body) <= 4096),
  media_id text,
  media_url text,
  -- WhatsApp message id ("wamid…"): unique, so a retried webhook is stored once.
  wa_message_id text unique,
  status text not null default 'received' check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  error text check (char_length(error) <= 500),
  product_ids uuid[] not null default '{}',
  meta jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index wa_messages_contact_idx on public.wa_messages (contact_id, created_at desc);
create index wa_messages_created_idx on public.wa_messages (created_at desc);

-- ================================================================ AI knowledge (lightweight RAG)
create table public.ai_knowledge (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('business', 'product', 'pricing', 'warranty', 'delivery', 'emi', 'faq', 'instruction', 'correction', 'document')),
  title text not null check (char_length(title) between 2 and 200),
  question text check (char_length(question) <= 1000),
  content text not null check (char_length(content) between 1 and 20000),
  product_id uuid references public.products (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  source text check (char_length(source) <= 200),
  is_active boolean not null default true,
  -- Instructions are always sent to the AI; other kinds only when they match the question.
  always_include boolean not null default false,
  version integer not null default 1,
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(question, '')), 'A')
    || setweight(to_tsvector('simple', coalesce(content, '')), 'B')
  ) stored,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_knowledge_search_idx on public.ai_knowledge using gin (search);
create index ai_knowledge_kind_idx on public.ai_knowledge (kind) where is_active;
create trigger ai_knowledge_updated_at before update on public.ai_knowledge
  for each row execute function private.set_updated_at();

create table public.ai_knowledge_versions (
  id uuid primary key default gen_random_uuid(),
  knowledge_id uuid not null references public.ai_knowledge (id) on delete cascade,
  version integer not null,
  kind text not null,
  title text not null,
  question text,
  content text not null,
  is_active boolean not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now(),
  unique (knowledge_id, version)
);

-- Every edit keeps the previous text, so any version can be restored.
create or replace function private.ai_knowledge_versioning()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (old.title, coalesce(old.question, ''), old.content, old.kind, old.is_active)
       is not distinct from (new.title, coalesce(new.question, ''), new.content, new.kind, new.is_active) then
      return new;
    end if;
    insert into public.ai_knowledge_versions (knowledge_id, version, kind, title, question, content, is_active, changed_by)
    values (old.id, old.version, old.kind, old.title, old.question, old.content, old.is_active, coalesce(old.updated_by, old.created_by))
    on conflict (knowledge_id, version) do nothing;
    new.version := old.version + 1;
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;
  return new;
end;
$$;
create trigger ai_knowledge_version before update on public.ai_knowledge
  for each row execute function private.ai_knowledge_versioning();

-- Full-text lookup used by the agent (server side) and the Training Center "Test AI".
create or replace function public.ai_knowledge_search(p_query text, p_limit integer default 4)
returns table (id uuid, kind text, title text, question text, content text, rank real)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select to_tsquery('simple', string_agg(w || ':*', ' | ')) as tsq
      from (select distinct lower(m[1]) as w
              from regexp_matches(coalesce(p_query, ''), '([[:alnum:]]{3,})', 'g') as m
             limit 12) words
  )
  select k.id, k.kind, k.title, k.question, k.content, ts_rank(k.search, q.tsq) as rank
    from public.ai_knowledge k, q
   where k.is_active and not k.always_include and q.tsq is not null and k.search @@ q.tsq
   order by rank desc, k.updated_at desc
   limit least(greatest(coalesce(p_limit, 4), 1), 10)
$$;
revoke all on function public.ai_knowledge_search(text, integer) from public, anon;
grant execute on function public.ai_knowledge_search(text, integer) to authenticated, service_role;

-- ================================================================ Message templates
-- kind 'product': product card layout (image / features / MRP / offer price / link).
-- kind 'automation': reminder text, optionally tied to an approved Meta template name.
create table public.wa_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('product', 'automation', 'report')),
  name text not null check (char_length(name) between 2 and 80),
  category_id uuid references public.categories (id) on delete cascade,
  automation text check (automation in ('abandoned_cart', 'checkout_recovery', 'payment_failed', 'price_drop', 'back_in_stock', 'new_product', 'special_offer', 'follow_up', 'retention')),
  is_default boolean not null default false,
  is_active boolean not null default true,
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  body text check (char_length(body) <= 1024),
  meta_template_name text check (meta_template_name is null or meta_template_name ~ '^[a-z0-9_]{1,512}$'),
  meta_language text not null default 'en',
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index wa_templates_one_default on public.wa_templates (kind, coalesce(category_id::text, ''), coalesce(automation, ''))
  where is_default;
create trigger wa_templates_updated_at before update on public.wa_templates
  for each row execute function private.set_updated_at();

insert into public.wa_templates (kind, name, is_default, config) values
  ('product', 'Default product card', true,
   '{"mode":"image_details","features":4,"show_mrp":true,"show_price":true,"show_link":false,"show_stock":true,"header":"","footer":""}');

insert into public.wa_templates (kind, name, automation, is_default, is_active, config, body) values
  ('automation', 'Cart reminder', 'abandoned_cart', true, false, '{"delay_hours":3,"max_sends":1}',
   'Hi {name}, you left {product} in your KING DAY cart. Reply here if you have any questions — we are happy to help.'),
  ('automation', 'Checkout reminder', 'checkout_recovery', true, false, '{"delay_hours":1,"max_sends":1}',
   'Hi {name}, your KING DAY order {order} is not complete yet. Reply here if you need help finishing it.'),
  ('automation', 'Payment failed', 'payment_failed', true, false, '{"delay_hours":0,"max_sends":1}',
   'Hi {name}, the payment for order {order} did not go through. You can retry or choose cash on delivery — reply here for help.'),
  ('automation', 'Price drop', 'price_drop', true, false, '{"delay_hours":0,"max_sends":1}',
   'Good news {name}! {product} is now {price}.'),
  ('automation', 'Back in stock', 'back_in_stock', true, false, '{"delay_hours":0,"max_sends":1}',
   'Hi {name}, {product} is back in stock at KING DAY. Reply here to reserve yours.'),
  ('automation', 'Lead follow-up', 'follow_up', true, false, '{"delay_hours":24,"max_sends":1}',
   'Hi {name}, just checking in from KING DAY about {product}. Do you have any other questions?'),
  ('automation', 'Customer retention', 'retention', true, false, '{"delay_hours":720,"max_sends":1}',
   'Hi {name}, thank you for shopping with KING DAY! Is everything going well with your {product}?');

-- ================================================================ Job queue (background work)
create table public.wa_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reply', 'lead_report', 'automation', 'campaign', 'follow_up')),
  contact_id uuid references public.wa_contacts (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  -- Same key = same job (stops duplicate reminders and duplicate lead reports).
  dedupe_key text unique,
  run_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'cancelled')),
  attempts integer not null default 0,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wa_jobs_due_idx on public.wa_jobs (run_at) where status = 'pending';
create index wa_jobs_contact_idx on public.wa_jobs (contact_id) where status = 'pending';
create trigger wa_jobs_updated_at before update on public.wa_jobs
  for each row execute function private.set_updated_at();

-- Claims up to p_limit due jobs (one worker at a time per job).
create or replace function public.wa_claim_jobs(p_limit integer default 10)
returns setof public.wa_jobs
language sql
security definer
set search_path = ''
as $$
  update public.wa_jobs j
     set status = 'running', attempts = j.attempts + 1
   where j.id in (
     select id from public.wa_jobs
      where (status = 'pending' and run_at <= now())
         or (status = 'running' and updated_at < now() - interval '10 minutes' and attempts < 3)
      order by run_at
      limit least(greatest(coalesce(p_limit, 10), 1), 50)
      for update skip locked)
  returning j.*
$$;
revoke all on function public.wa_claim_jobs(integer) from public, anon, authenticated;
grant execute on function public.wa_claim_jobs(integer) to service_role;

-- ================================================================ AI usage (daily totals)
create table public.ai_usage_daily (
  day date not null,
  feature text not null check (char_length(feature) <= 40),
  model text not null check (char_length(model) <= 80),
  calls integer not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  -- Estimated cost in micro-dollars (0 on the free tier; shown as "if paid").
  est_cost_micro bigint not null default 0,
  primary key (day, feature, model)
);

create or replace function public.ai_usage_add(p_feature text, p_model text, p_in integer, p_out integer, p_cost_micro bigint default 0)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.ai_usage_daily (day, feature, model, calls, tokens_in, tokens_out, est_cost_micro)
  values ((now() at time zone 'Asia/Kolkata')::date, left(p_feature, 40), left(p_model, 80), 1, greatest(p_in, 0), greatest(p_out, 0), greatest(p_cost_micro, 0))
  on conflict (day, feature, model) do update
     set calls = public.ai_usage_daily.calls + 1,
         tokens_in = public.ai_usage_daily.tokens_in + excluded.tokens_in,
         tokens_out = public.ai_usage_daily.tokens_out + excluded.tokens_out,
         est_cost_micro = public.ai_usage_daily.est_cost_micro + excluded.est_cost_micro
$$;
revoke all on function public.ai_usage_add(text, text, integer, integer, bigint) from public, anon, authenticated;
grant execute on function public.ai_usage_add(text, text, integer, integer, bigint) to service_role;

-- ================================================================ System logs (kept 30 days)
create table public.ai_logs (
  id bigint generated always as identity primary key,
  level text not null check (level in ('info', 'warn', 'error')),
  source text not null check (char_length(source) <= 40),
  message text not null check (char_length(message) <= 1000),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index ai_logs_created_idx on public.ai_logs (created_at desc);

create or replace function public.ai_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.ai_logs where created_at < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.wa_jobs where status in ('done', 'cancelled') and updated_at < now() - interval '14 days';
  delete from public.wa_jobs where status = 'failed' and updated_at < now() - interval '30 days';
  return n;
end;
$$;
revoke all on function public.ai_cleanup() from public, anon, authenticated;
grant execute on function public.ai_cleanup() to service_role;

-- ================================================================ Row Level Security
alter table public.wa_contacts enable row level security;
alter table public.wa_messages enable row level security;
alter table public.ai_knowledge enable row level security;
alter table public.ai_knowledge_versions enable row level security;
alter table public.wa_templates enable row level security;
alter table public.wa_jobs enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.ai_logs enable row level security;

-- Staff with the WhatsApp permission. The webhook/worker uses the service role (bypasses RLS).
create policy "wa_contacts: view" on public.wa_contacts for select to authenticated using ((select private.can('whatsapp', 'view')));
create policy "wa_contacts: edit" on public.wa_contacts for update to authenticated
  using ((select private.can('whatsapp', 'edit'))) with check ((select private.can('whatsapp', 'edit')));
create policy "wa_contacts: delete" on public.wa_contacts for delete to authenticated using ((select private.can('whatsapp', 'delete')));

create policy "wa_messages: view" on public.wa_messages for select to authenticated using ((select private.can('whatsapp', 'view')));
-- Staff add internal notes directly; outgoing messages go through the server (service role).
create policy "wa_messages: add note" on public.wa_messages for insert to authenticated
  with check (direction = 'note' and sender = 'staff' and created_by = (select auth.uid()) and (select private.can('whatsapp', 'edit')));

create policy "ai_knowledge: view" on public.ai_knowledge for select to authenticated using ((select private.can('whatsapp', 'view')));
create policy "ai_knowledge: create" on public.ai_knowledge for insert to authenticated with check ((select private.can('whatsapp', 'create')));
create policy "ai_knowledge: edit" on public.ai_knowledge for update to authenticated
  using ((select private.can('whatsapp', 'edit'))) with check ((select private.can('whatsapp', 'edit')));
create policy "ai_knowledge: delete" on public.ai_knowledge for delete to authenticated using ((select private.can('whatsapp', 'delete')));
create policy "ai_knowledge_versions: view" on public.ai_knowledge_versions for select to authenticated using ((select private.can('whatsapp', 'view')));

create policy "wa_templates: view" on public.wa_templates for select to authenticated using ((select private.can('whatsapp', 'view')));
create policy "wa_templates: write" on public.wa_templates for all to authenticated
  using ((select private.can('whatsapp', 'edit'))) with check ((select private.can('whatsapp', 'edit')));

create policy "wa_jobs: view" on public.wa_jobs for select to authenticated using ((select private.can('whatsapp', 'view')));
create policy "ai_usage_daily: view" on public.ai_usage_daily for select to authenticated using ((select private.can('whatsapp', 'view')));
create policy "ai_logs: view" on public.ai_logs for select to authenticated using ((select private.can('whatsapp', 'view')));

grant select, update, delete on public.wa_contacts to authenticated;
grant select, insert on public.wa_messages to authenticated;
grant select, insert, update, delete on public.ai_knowledge to authenticated;
grant select on public.ai_knowledge_versions to authenticated;
grant select, insert, update, delete on public.wa_templates to authenticated;
grant select on public.wa_jobs, public.ai_usage_daily, public.ai_logs to authenticated;
revoke all on public.wa_contacts, public.wa_messages, public.ai_knowledge, public.ai_knowledge_versions,
  public.wa_templates, public.wa_jobs, public.ai_usage_daily, public.ai_logs from anon;

commit;
