-- 0069 COD advance (₹199 confirmation) on/off: store-wide, per category, per product.
-- UPDATE ONLY: everything stays ON (same as today) until switched off in admin.
-- Down (manual): alter table public.products drop column cod_advance; alter table public.categories drop column cod_advance;
--   delete from public.store_settings where key = 'checkout.cod_advance_enabled';
alter table public.products add column if not exists cod_advance boolean not null default true;
alter table public.categories add column if not exists cod_advance boolean not null default true;
insert into public.store_settings (key, value, is_public) values ('checkout.cod_advance_enabled', 'true'::jsonb, true)
  on conflict (key) do nothing;
select 'migration_0069_ok' as result;
