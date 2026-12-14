-- 0072 WhatsApp OTP login: one-time codes (hashed), server-only (no policies = no browser access).
-- Down (manual): drop table public.login_otps;
create table if not exists public.login_otps (
  id uuid primary key default gen_random_uuid(),
  mobile text not null,
  code_hash text not null,
  attempts smallint not null default 0,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists login_otps_mobile_idx on public.login_otps (mobile, created_at desc);
alter table public.login_otps enable row level security;
revoke all on public.login_otps from anon, authenticated;
insert into public.store_settings (key, value, is_public) values ('auth.otp_template', '""'::jsonb, false) on conflict (key) do nothing;
select 'migration_0072_ok' as result;
