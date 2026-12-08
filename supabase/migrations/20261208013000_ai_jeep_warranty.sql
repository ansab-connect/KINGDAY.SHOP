-- Kids jeep battery warranty: told only when the customer asks (applied live 2026-12-08).
insert into public.ai_knowledge (kind, module, title, content, always_include, is_active)
select 'warranty', 'jeep_car', 'Kids jeep battery warranty', $t$Kids jeeps / cars priced ₹5,000 and above have a 5-month battery warranty.
ONLY tell this when the customer asks about warranty or guarantee. Never mention warranty on your own (not in product details, offers, comparisons or price talks).$t$, false, true
where not exists (select 1 from public.ai_knowledge where title = 'Kids jeep battery warranty');
update public.ai_knowledge set content = replace(replace(content, 'Give clear prices, mention warranty/service, offer real photos', 'Give clear prices, offer real photos'), 'explain the value (quality, warranty, after-sales service)', 'explain the value (quality, after-sales service)') || E'\n- Warranty: never bring it up yourself; answer only if the customer asks.'
where title = 'How to talk with Kerala customers' and content not like '%never bring it up yourself%';
