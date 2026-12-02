-- 0058 Per-product Bajaj Finserv EMI switch (UPDATE ONLY: every existing product keeps showing EMI).
-- Down (manual): alter table public.products drop column bajaj_emi;
alter table public.products add column if not exists bajaj_emi boolean not null default true;
comment on column public.products.bajaj_emi is 'Show "Bajaj Finserv EMI available" on the product page and card.';
select 'migration_0058_ok' as result;
