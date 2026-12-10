-- 0063 Customer ID from the mobile number (owner, 2026-12-10).
-- KD-CUS-<last 4 digits of the mobile>, e.g. +91 98765 43210 → KD-CUS-3210.
-- Same last 4 digits as another customer → KD-CUS-3210-2, -3, … (first come, first served).
-- No mobile number → the old running number (KD-CUS-000012); it switches to the mobile
-- form when a mobile number is added. Existing customers with a mobile are renumbered now.
-- Bills keep the Customer ID they were printed with (bills.customer_code is a snapshot).
-- Down (manual): restore private.profile_identity() from 20261114001800 and the old check
--   (customer_code ~ '^KD-CUS-[0-9]{6,}$') after renumbering; drop function
--   private.mobile_customer_code(text, uuid); drop function public.customer_code_preview(text).

alter table public.profiles drop constraint if exists profiles_customer_code_check;
alter table public.profiles add constraint profiles_customer_code_check
  check (customer_code ~ '^KD-CUS-([0-9]{4}(-[0-9]{1,3})?|[0-9]{6,})$');

-- The Customer ID a mobile number gets (p_self: the profile itself, so it can keep its own).
create or replace function private.mobile_customer_code(p_mobile text, p_self uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text := 'KD-CUS-' || right(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), 4);
  v_try text;
begin
  if length(v_base) <> 11 then return null; end if;
  if not exists (select 1 from public.profiles where customer_code = v_base and id is distinct from p_self) then
    return v_base;
  end if;
  for i in 2..999 loop
    v_try := v_base || '-' || i;
    if not exists (select 1 from public.profiles where customer_code = v_try and id is distinct from p_self) then
      return v_try;
    end if;
  end loop;
  return null;
end;
$$;

create or replace function private.profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.mobile_e164 := private.normalize_mobile(new.phone);
  if tg_op = 'INSERT' then
    new.customer_code := coalesce(new.customer_code, private.mobile_customer_code(new.mobile_e164, new.id),
                                  'KD-CUS-' || lpad(nextval('private.customer_code_seq')::text, 6, '0'));
  else
    new.customer_code := coalesce(old.customer_code, 'KD-CUS-' || lpad(nextval('private.customer_code_seq')::text, 6, '0'));
    -- A running-number ID switches to the mobile form once the customer has a mobile number.
    if new.mobile_e164 is not null and new.customer_code ~ '^KD-CUS-[0-9]{6,}$' then
      new.customer_code := coalesce(private.mobile_customer_code(new.mobile_e164, new.id), new.customer_code);
    end if;
  end if;
  return new;
end;
$$;

-- Renumber existing customers that have a mobile number, oldest first (they win ties).
do $$
declare r record;
begin
  for r in select id from public.profiles where mobile_e164 is not null and customer_code ~ '^KD-CUS-[0-9]{6,}$' order by created_at, id loop
    update public.profiles set phone = phone where id = r.id;
  end loop;
end $$;

-- Billing counter: the ID a new customer with this mobile would get (staff only).
create or replace function public.customer_code_preview(p_mobile text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then return null; end if;
  return private.mobile_customer_code(private.normalize_mobile(p_mobile), null);
end;
$$;
revoke all on function public.customer_code_preview(text) from public, anon;
grant execute on function public.customer_code_preview(text) to authenticated;

select 'migration_0063_ok' as result, count(*) filter (where customer_code ~ '^KD-CUS-[0-9]{4}') as mobile_ids,
       count(*) filter (where customer_code ~ '^KD-CUS-[0-9]{6,}$') as number_ids
  from public.profiles;
