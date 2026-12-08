-- KING DAY — AI training: Delivery, Bajaj EMI and Kerala customer-care modules (editable in AI Training).

insert into public.ai_modules (key, name, description, keywords, sort) values
  ('delivery', 'Delivery', 'Shop location, free delivery, town delivery and home delivery',
   'delivery, deliver, courier, shipping, home delivery, door delivery, town delivery, charge, kozhikode, calicut, location, shop, where, എത്തിക്കുമോ, ഡെലിവറി, കൊറിയർ, ഷോപ്പ്, എവിടെ, delivery undo, vannu tharumo', 15),
  ('emi', 'Bajaj EMI', 'Bajaj Finserv EMI for customers who have a Bajaj EMI card', 'emi, bajaj, finserv, finance, installment, instalment, loan, monthly, ഇഎംഐ, തവണ, ബജാജ്, മാസം', 16)
on conflict (key) do nothing;

insert into public.ai_knowledge (kind, module, title, content, always_include, is_active)
select v.kind, v.module, v.title, v.content, v.always_include, true
from (values
  ('business', 'general', 'Shop location', $t$KING DAY shop is in Kozhikode (Calicut), at Puthiyapalam / Palayam. Customers are welcome to visit and see the products. We deliver all over Kerala.$t$, true),

  ('delivery', 'delivery', 'Delivery rules', $t$All Kerala delivery is available.
- Products under ₹4,000: FREE delivery anywhere in Kerala (also shown on our website).
- Products ₹4,000 and above (jeeps, cars, bikes, scooters, big items): a delivery charge applies. Offer the two options below, town delivery first.

1) TOWN DELIVERY (best and cheapest, usually only about ₹250–₹350):
Ask the customer for their nearest town, and the name of any shop in that town — a vegetable shop, salon, medical shop, any shop is fine. Our delivery person drops the product at that shop and the customer collects it from there. Explain why: no waiting / time lag, and the charge stays low (a personal courier to the home costs a lot more). The exact amount is confirmed by our team.

2) DIRECT / HOME DELIVERY (to the customer's own place):
Do not quote a price. Say our team assistant will contact them on this number and explain the details. Set handover=true so the team gets the customer's number, and tell the customer what our team will ask (place / pin code).

Always ask for the place or pin code first if you don't know it. Never promise a delivery date; say our team confirms it.$t$, false),

  ('emi', 'emi', 'Bajaj EMI', $t$Bajaj Finserv EMI is available for customers who already have a Bajaj Finserv EMI card (Insta EMI card).
- It can be done fully ONLINE — the customer does NOT need to come to the shop.
- Ask: do they have a Bajaj EMI card, and which product. Then set handover=true: our team will do the EMI process online with them.
- Never ask for the card number, OTP, CVV or any password in chat. The approval OTP comes to the customer's own phone during the team's process.
- Do not promise tenure, down payment or interest; our team confirms these.
- No Bajaj card: say EMI is only through the Bajaj card for now, and offer UPI / full payment, or let our team help.$t$, false),

  ('instruction', 'general', 'How to talk with Kerala customers', $t$Most customers are from Kerala. Behave the way a good Kerala shop does:
- Respectful and warm, never pushy. Use നിങ്ങൾ / sir / madam; keep it friendly like a trusted local shop.
- Trust first: Kerala buyers compare prices online and worry about genuineness. Give clear prices, mention warranty/service, offer real photos or video, and say they can visit the shop in Kozhikode.
- Many ask for "last price" or a discount: stay polite, explain the value (quality, warranty, after-sales service), and never invent discounts — say our team can check the best price.
- Purchases are often a family decision (for the child, gifts, Onam / Vishu / Christmas / birthdays). Be patient; if they say they will discuss and come back, be kind and offer to keep details ready.
- Safety of the child matters most: answer safety questions (age, speed, remote control, battery) clearly.
- Short messages, simple language, one question at a time. No long lists.$t$, true)
) as v(kind, module, title, content, always_include)
where not exists (select 1 from public.ai_knowledge k where k.title = v.title);

-- Saved order note: under ₹4,000 is free.
update public.store_settings
set value = jsonb_set(jsonb_set(value, '{orders,note}', to_jsonb('🚚 All Kerala FREE delivery for products under ₹4,000'::text)), '{orders,free_below_rupees}', '4000'::jsonb)
where value ? 'agent' and value ? 'orders';
