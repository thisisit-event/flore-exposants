-- La rubrique « Mes demandes » s'appelle désormais « Mes messages » : les messages d'erreur des fonctions suivent.
-- Réécriture de chaque fonction concernée à partir de sa propre définition (droits, SECURITY DEFINER et search_path conservés).
do $$
declare
  r record;
begin
  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'prive', 'droits')
      and p.prosrc like '%Mes demandes%'
  loop
    execute replace(pg_get_functiondef(r.oid), 'Mes demandes', 'Mes messages');
  end loop;
end
$$;
