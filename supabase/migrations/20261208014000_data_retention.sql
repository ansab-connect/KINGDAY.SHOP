-- KING DAY — temporary data is removed after 20 days; permanent data is never touched.
--
-- PERMANENT (kept forever): customers and leads (wa_contacts: name, number, stage, score,
--   interests, summary), staff notes, orders, payments, invoices, bills, products, stock,
--   AI training (knowledge + modules), templates, accounts, audit log.
-- TEMPORARY (removed by public.ai_cleanup, run by the worker /api/whatsapp/cron):
--   WhatsApp chat lines            20 days (owner can raise it in AI Agent settings; the lead's summary stays)
--   unfinished WhatsApp orders     20 days (never paid / cancelled; paid ones stay)
--   AI logs                        14 days
--   finished / failed jobs          3 / 14 days
--   Razorpay webhook duplicates    20 days (only used to ignore repeats of the same event)
--   closed password-reset requests 20 days (done, rejected or expired)
--   read notifications             20 days (unread ones stay)
--   affiliate visit links          30 days (commission is only given within 30 days of the visit)
--   old AI training versions       last 5 kept per entry

begin;

drop function if exists public.ai_cleanup(integer);

create or replace function public.ai_cleanup(p_message_days integer default 20)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  d integer := greatest(20, least(coalesce(p_message_days, 20), 730));
  c integer;
begin
  -- Chat lines (staff notes are kept: they are the team's own records).
  delete from public.wa_messages where direction <> 'note' and created_at < now() - make_interval(days => d);
  get diagnostics c = row_count; n := n + c;
  -- Product-card captions are rebuilt from the catalogue anyway: keep only the title line after 7 days.
  update public.wa_messages set body = split_part(body, E'\n', 1) || ' ' || split_part(body, E'\n', 2), meta = '{}'::jsonb
    where kind = 'product' and created_at < now() - interval '7 days' and body like '%' || E'\n' || '%' || E'\n' || '%';
  delete from public.ai_logs where created_at < now() - interval '14 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.wa_jobs where status in ('done', 'cancelled') and updated_at < now() - interval '3 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.wa_jobs where status = 'failed' and updated_at < now() - interval '14 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.wa_orders where status in ('details', 'cancelled') and created_at < now() - interval '20 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.ai_usage_daily where day < current_date - 400;
  delete from public.ai_knowledge_versions v
    where v.id in (select id from (select id, row_number() over (partition by knowledge_id order by version desc) rn from public.ai_knowledge_versions) x where x.rn > 5);
  get diagnostics c = row_count; n := n + c;

  -- Website temporary data.
  delete from public.payment_webhook_events where received_at < now() - interval '20 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.password_reset_requests
    where (status in ('completed', 'rejected', 'expired') or expires_at < now() - interval '1 day')
      and requested_at < now() - interval '20 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.notifications where read_at is not null and created_at < now() - interval '20 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.affiliate_visits where at < now() - interval '30 days';
  get diagnostics c = row_count; n := n + c;
  return n;
end;
$$;
revoke all on function public.ai_cleanup(integer) from public, anon, authenticated;
grant execute on function public.ai_cleanup(integer) to service_role;

-- Chat history: 20 days from now on (only lowers a saved value; a shorter one is impossible).
update public.store_settings
  set value = jsonb_set(value, '{storage,message_days}', '20'::jsonb, true), updated_at = now()
  where key = 'ai.settings' and coalesce((value #>> '{storage,message_days}')::int, 90) > 20;

commit;
