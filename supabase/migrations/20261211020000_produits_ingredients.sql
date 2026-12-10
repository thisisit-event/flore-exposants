-- Produits : la composition se construit ingrédient par ingrédient, chacun avec la photo de son étiquette.
-- produits.ingredients = [{ "nom": "Farine de riz", "marque": "Schär", "etiquette": "<exposant_id>/etiquette/<fichier>" }]
-- La photo est un document de type « etiquette » de l'exposant ; un chemin qui ne lui appartient pas est ignoré.
-- composition (texte) reste la version lisible, recalculée par l'espace à partir des ingrédients.

alter table public.produits
  add column if not exists ingredients jsonb not null default '[]'::jsonb
  check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) <= 30);

create or replace function prive.ingredients_propres(p_exposant uuid, p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_nom text;
  v_chemin text;
  v_res jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 30 then
    raise exception 'Un produit compte 30 ingrédients au maximum.';
  end if;
  for v_item in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Ingrédient invalide.';
    end if;
    v_nom := public.texte_propre(v_item ->> 'nom', 120);
    if v_nom is null then
      raise exception 'Chaque ingrédient doit avoir un nom.';
    end if;
    v_chemin := v_item ->> 'etiquette';
    if v_chemin is not null and not exists (
         select 1 from public.documents d
          where d.exposant_id = p_exposant and d.type = 'etiquette' and d.chemin = v_chemin) then
      v_chemin := null;
    end if;
    v_res := v_res || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
               'nom', v_nom,
               'marque', public.texte_propre(v_item ->> 'marque', 80),
               'etiquette', v_chemin)));
  end loop;
  return v_res;
end;
$$;
revoke all on function prive.ingredients_propres(uuid, jsonb) from public, anon, authenticated;

-- Enregistrement des produits : les ingrédients suivent, et jusqu'à 150 photos d'étiquettes par exposant
do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := v_def;
  v_neuf := replace(v_neuf,
    'insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, vegan, source, allergenes, frais, ordre, composition, prix_public, format_mini)',
    'insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, vegan, source, allergenes, frais, ordre, composition, prix_public, format_mini, ingredients)');
  v_neuf := replace(v_neuf,
    E'coalesce((v_item ->> ''format_mini'')::boolean, false));',
    E'coalesce((v_item ->> ''format_mini'')::boolean, false),\n                  case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ''[]''::jsonb end);');
  v_neuf := replace(v_neuf,
    E'format_mini  = coalesce((v_item ->> ''format_mini'')::boolean, false)\n          where id = v_prod_id',
    E'format_mini  = coalesce((v_item ->> ''format_mini'')::boolean, false),\n            ingredients  = case when v_item ? ''ingredients'' then prive.ingredients_propres(v_id, v_item -> ''ingredients'') else ingredients end\n          where id = v_prod_id');
  v_neuf := replace(v_neuf, E'when ''etiquette'' then 40 else 5 end', E'when ''etiquette'' then 150 else 5 end');
  if v_neuf = v_def or (length(v_neuf) - length(v_def)) < 200 then
    raise exception 'prive.dossier_enregistrer : remplacements non appliqués (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
