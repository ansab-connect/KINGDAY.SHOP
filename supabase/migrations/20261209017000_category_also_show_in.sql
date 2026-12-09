-- Category "Also show in": a category's products (and the categories inside it) also list in
-- the categories chosen here, e.g. Tricycles also shows inside Toys. One level: links are not
-- followed through other links.
-- Down (manual): alter table public.categories drop column also_show_in;
alter table public.categories add column if not exists also_show_in uuid[] not null default '{}';
comment on column public.categories.also_show_in is 'Other categories where this category''s products also show (category ids).';
select 'migration_category_also_show_in_ok' as result;
