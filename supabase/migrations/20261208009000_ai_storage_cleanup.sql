-- KING DAY — keep the WhatsApp AI database small. Runs from the worker (/api/whatsapp/cron).
-- Kept forever: customers (name, number, stage, interests, summary), paid orders, knowledge.
-- Removed: old chat lines, finished jobs, old logs, unpaid/cancelled orders, old knowledge versions.

drop function if exists public.ai_cleanup();

create or replace function public.ai_cleanup(p_message_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  d integer := greatest(30, least(coalesce(p_message_days, 90), 730));
  c integer;
begin
  -- Chat lines older than the limit (the customer's summary and interests stay on wa_contacts).
  delete from public.wa_messages where created_at < now() - make_interval(days => d);
  get diagnostics c = row_count; n := n + c;
  -- Product-card captions are rebuilt from the catalogue anyway: keep only the title line after 7 days.
  update public.wa_messages set body = split_part(body, E'\n', 1) || ' ' || split_part(body, E'\n', 2), meta = '{}'::jsonb
    where kind = 'product' and created_at < now() - interval '7 days' and body like '%' || E'\n' || '%' || E'\n' || '%';
  delete from public.ai_logs where created_at < now() - interval '14 days';
  get diagnostics c = row_count; n := n + c;
  delete from public.wa_jobs where status in ('done', 'cancelled') and updated_at < now() - interval '3 days';
  delete from public.wa_jobs where status = 'failed' and updated_at < now() - interval '14 days';
  delete from public.wa_orders where status in ('details', 'cancelled') and created_at < now() - interval '30 days';
  delete from public.ai_usage_daily where day < current_date - 400;
  -- Only the last 5 versions of each knowledge entry.
  delete from public.ai_knowledge_versions v
    where v.id in (select id from (select id, row_number() over (partition by knowledge_id order by version desc) rn from public.ai_knowledge_versions) x where x.rn > 5);
  return n;
end;
$$;
revoke all on function public.ai_cleanup(integer) from public, anon, authenticated;
grant execute on function public.ai_cleanup(integer) to service_role;
