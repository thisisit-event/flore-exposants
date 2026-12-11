-- Espace exposant · Mes produits : où le produit est fabriqué et comment il se conserve (demande de Morgan du 11/12/2026).
--   produits.fabrication  : 'atelier' (mon atelier ou ma cuisine), 'laboratoire' (laboratoire loué ou partagé),
--                           'sur_place' (préparé sur le stand le jour J), 'fournisseur' (acheté à un fabricant).
--   produits.conservation : 'ambiant', 'frais' (0 à 4 °C), 'surgele' (−18 °C). « frais » (booléen existant) suit :
--                           vrai dès que le produit se garde au froid, pour les écrans qui le lisent encore.
-- Les deux sont facultatifs (null = pas encore indiqué). La chaîne du froid du stand (transport, stockage) est
-- demandée dans le formulaire de l'édition (parametres.formulaire), pas ici.

alter table public.produits
  add column if not exists fabrication text check (fabrication in ('atelier', 'laboratoire', 'sur_place', 'fournisseur')),
  add column if not exists conservation text check (conservation in ('ambiant', 'frais', 'surgele'));

do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := v_def;
  v_neuf := replace(v_neuf,
    'composition, prix_public, format_mini, ingredients, emballe, etiquettes)',
    'composition, prix_public, format_mini, ingredients, emballe, etiquettes, fabrication, conservation)');
  v_neuf := replace(v_neuf,
    E'case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else ''[]''::jsonb end);',
    E'case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else ''[]''::jsonb end,\n'
    || E'                  case when (v_item ->> ''fabrication'') in (''atelier'', ''laboratoire'', ''sur_place'', ''fournisseur'') then v_item ->> ''fabrication'' end,\n'
    || E'                  case when (v_item ->> ''conservation'') in (''ambiant'', ''frais'', ''surgele'') then v_item ->> ''conservation'' end);');
  v_neuf := replace(v_neuf,
    E'etiquettes   = case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else etiquettes end',
    E'etiquettes   = case when v_item ? ''etiquettes'' then prive.etiquettes_propres(v_id, v_item -> ''etiquettes'') else etiquettes end,\n'
    || E'            fabrication  = case when v_item ? ''fabrication'' then (case when (v_item ->> ''fabrication'') in (''atelier'', ''laboratoire'', ''sur_place'', ''fournisseur'') then v_item ->> ''fabrication'' end) else fabrication end,\n'
    || E'            conservation = case when v_item ? ''conservation'' then (case when (v_item ->> ''conservation'') in (''ambiant'', ''frais'', ''surgele'') then v_item ->> ''conservation'' end) else conservation end');
  if (length(v_neuf) - length(v_def)) < 600 then
    raise exception 'prive.dossier_enregistrer : remplacements non appliqués (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;

-- « frais » suit la conservation quand elle est indiquée
create or replace function droits.produit_conservation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.conservation is not null then
    new.frais := new.conservation in ('frais', 'surgele');
  end if;
  return new;
end;
$$;
drop trigger if exists produit_conservation on public.produits;
create trigger produit_conservation before insert or update on public.produits
  for each row execute function droits.produit_conservation();
revoke execute on function droits.produit_conservation() from public, anon, authenticated;
