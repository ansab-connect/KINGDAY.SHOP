-- 0071 Advance reminders: remind the team (and the customer) about an advance-paid product on a date and time.
-- Down (manual): alter table public.bill_advances drop column remind_on, drop column remind_hour, drop column last_reminded_on;
alter table public.bill_advances add column if not exists remind_on date;
alter table public.bill_advances add column if not exists remind_hour smallint not null default 9 check (remind_hour in (9, 13, 18));
alter table public.bill_advances add column if not exists last_reminded_on date;
create index if not exists bill_advances_remind_idx on public.bill_advances (remind_on) where status = 'open' and remind_on is not null;
select 'migration_0071_ok' as result;
