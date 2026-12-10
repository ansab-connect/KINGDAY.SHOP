-- 0061 Owner (2026-12-10): the Kerala/TN/KA pincode list is for ad targeting only, not the website.
-- COD stays open for every pincode (empty list = everywhere). The ₹199 COD advance stays.
update public.store_settings set value = '[]'::jsonb where key = 'checkout.cod_pincode_prefixes';
select 'migration_0061_ok' as result;
