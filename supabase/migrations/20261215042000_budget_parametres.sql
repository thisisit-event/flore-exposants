-- BP 2027 natif : paramètres chiffrés du calcul (courbe de ventes, points de contrôle, ventes par tarif à l'ouverture,
-- règles des plans de secours) rangés en base, jamais dans le code du dépôt. Mêmes droits que budget_etat (RLS de la table).
alter table public.budget_etat add column if not exists parametres jsonb not null default '{}'::jsonb
  check (jsonb_typeof(parametres) = 'object');
alter table public.budget_etat alter column vendus_base set default 0;
