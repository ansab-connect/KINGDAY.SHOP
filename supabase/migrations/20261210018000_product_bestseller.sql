-- Product "Bestseller" switch: marked products show in the homepage Bestsellers section and get
-- a Bestseller tag (until sales analytics pick them automatically).
-- Down (manual): alter table public.products drop column is_bestseller;
alter table public.products add column if not exists is_bestseller boolean not null default false;
comment on column public.products.is_bestseller is 'Shown in the homepage Bestsellers section and tagged Bestseller.';
select 'migration_product_bestseller_ok' as result;
