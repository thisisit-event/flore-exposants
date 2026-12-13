-- Opérations bancaires : le projet AINTERCOM existe aussi dans les relevés 2026 (13/12/2026).
alter table public.budget_operations drop constraint budget_operations_projet_check;
alter table public.budget_operations add constraint budget_operations_projet_check check (projet in ('FLORE', 'Association', 'Interne', 'AINTERCOM'));
