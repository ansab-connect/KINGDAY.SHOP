-- 0059 Per-product cash on delivery switch (UPDATE ONLY: every existing product keeps COD).
-- Down (manual): alter table public.products drop column cod_allowed;
alter table public.products add column if not exists cod_allowed boolean not null default true;
comment on column public.products.cod_allowed is 'Offer cash on delivery for this product (the store-wide switch and price range still apply).';
select 'migration_0059_ok' as result;
