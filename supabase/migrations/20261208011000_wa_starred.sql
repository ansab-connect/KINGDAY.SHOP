-- Staff can star (favourite) WhatsApp chats; one boolean per contact, no extra rows.
alter table public.wa_contacts add column if not exists starred boolean not null default false;
create index if not exists wa_contacts_starred_idx on public.wa_contacts (last_contact_at desc) where starred;
