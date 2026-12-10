-- Produits finis emballés (comme en grande surface) : l'étiquette fait foi.
-- produits.emballe = true : pas d'ingrédients à décrire, une à quatre photos de l'étiquette du produit suffisent.
-- produits.etiquettes = ["<exposant_id>/etiquette/<fichier>", ...] (documents « etiquette » de l'exposant ; un chemin étranger est ignoré).

alter table public.produits
  add column if not exists emballe boolean not null default false,
  add column if not exists etiquettes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(etiquettes) = 'array' and jsonb_array_length(etiquettes) <= 4);

create or replace function prive.etiquettes_propres(p_exposant uuid, p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_chemin text;
  v_res jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 4 then
    raise exception 'Quatre photos d''étiquette au maximum par produit.';
  end if;
  for v_chemin in select value from jsonb_array_elements_text(p) loop
    if not (v_res ? v_chemin) and exists (
         select 1 from public.documents d
          where d.exposant_id = p_exposant and d.type = 'etiquette' and d.chemin = v_chemin) then
      v_res := v_res || to_jsonb(v_chemin);
    end if;
  end loop;
  return v_res;
end;
$$;
revoke all on function prive.etiquettes_propres(uuid, jsonb) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := v_def;
  v_neuf := replace(v_neuf,
    'composition, prix_public, format_mini, ingredients)',
    'composition, prix_public, format_mini, ingredients, emballe, etiquettes)');
  v_neuf := replace(v_neuf,
    E'case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ''[]''::jsonb end);',
    E'case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ''[]''::jsonb end,\n                  coalesce((v_item ->> ''emballe'')::boolean, false),\n                  case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else ''[]''::jsonb end);');
  v_neuf := replace(v_neuf,
    E'ingredients  = case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ingredients end',
    E'ingredients  = case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ingredients end,\n            emballe      = case when v_item ? ''emballe'' then coalesce((v_item ->> ''emballe'')::boolean, false) else emballe end,\n            etiquettes   = case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else etiquettes end');
  if (length(v_neuf) - length(v_def)) < 400 then
    raise exception 'prive.dossier_enregistrer : remplacements non appliqués (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
