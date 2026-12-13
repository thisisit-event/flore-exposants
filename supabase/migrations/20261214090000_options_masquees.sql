-- Options exposant masquées en attendant le point avec Ainterexpo (13/12) : les exposants créent leur compte
-- et réservent d'abord ; chaque option est ensuite rendue visible d'un clic depuis l'onglet Ainterexpo du QG
-- (interrupteur « Visible par les exposants », qui écrit options_catalogue.actif, droits admin déjà en place).
--
-- 1. Une option masquée après coup reste enregistrable par l'exposant qui l'avait déjà choisie
--    (sinon il ne pourrait plus enregistrer « Mon stand ») ; une nouvelle option masquée est toujours refusée.
--    Au lieu de tout effacer puis tout réinsérer, on vérifie avant d'effacer ce qui n'est plus dans la liste.
-- 2. Toutes les options sont masquées ; les choix déjà faits (exposant_options) ne changent pas.
do $$
declare
  v_def text;
  v_suppr constant text := E'    delete from public.exposant_options where exposant_id = v_id;\n    for v_item in select value from jsonb_array_elements(v_liste) loop';
  v_cat   constant text := E'      select * into v_cat from public.options_catalogue c where c.code = v_code and c.actif;';
  v_fin   constant text := E'      on conflict (exposant_id, option_code) do update set quantite = excluded.quantite;\n    end loop;';
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  if position(v_suppr in v_def) = 0 or position(v_cat in v_def) = 0 or position(v_fin in v_def) = 0 then
    raise exception 'prive.dossier_enregistrer : bloc « options » introuvable (texte de la fonction inattendu).';
  end if;
  v_def := replace(v_def, v_suppr, E'    for v_item in select value from jsonb_array_elements(v_liste) loop');
  v_def := replace(v_def, v_cat,
    E'      select * into v_cat from public.options_catalogue c where c.code = v_code\n'
    || E'         and (c.actif or exists (select 1 from public.exposant_options o where o.exposant_id = v_id and o.option_code = c.code));');
  v_def := replace(v_def, v_fin,
    E'      on conflict (exposant_id, option_code) do update set quantite = excluded.quantite;\n    end loop;\n'
    || E'    delete from public.exposant_options o where o.exposant_id = v_id\n'
    || E'       and o.option_code not in (select x.value ->> ''code'' from jsonb_array_elements(v_liste) x where x.value ->> ''code'' is not null);');
  execute v_def;

  update public.options_catalogue set actif = false where actif;
end $$;
