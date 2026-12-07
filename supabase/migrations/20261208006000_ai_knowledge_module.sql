-- 0060 AI Training Center: module-wise knowledge.
-- Every knowledge entry belongs to one module: "general" (whole shop) or one main product
-- section (jeep_car, scooter, bike, toys, cycles). When a customer asks about a section, all
-- active entries of that module are given to the AI, plus the general ones that match.
-- Down (manual): alter table public.ai_knowledge drop column module;

begin;

alter table public.ai_knowledge
  add column if not exists module text not null default 'general'
  check (module in ('general', 'jeep_car', 'scooter', 'bike', 'toys', 'cycles'));

create index if not exists ai_knowledge_module_idx on public.ai_knowledge (module) where is_active;

commit;
