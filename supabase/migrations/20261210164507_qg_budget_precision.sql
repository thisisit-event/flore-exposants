-- FLORE 2027 · QG · 14 · Lignes du BP : prix HT sans arrondi (le BP calcule le HT depuis le TTC : 28,1636 €)
alter table public.budget_lignes
  alter column pu_ht      type numeric,
  alter column q_objectif type numeric,
  alter column deja       type numeric;
