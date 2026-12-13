-- Prénom et nom du responsable dans deux cases (demande de Morgan du 13/12/2026)
-- exposants.responsable (« Prénom Nom ») reste rempli : le QG, les exports et le « Bonjour Prénom » de l'espace s'en servent.
-- Deux colonnes exactes s'ajoutent, pour qu'un prénom composé (« Marie Claire ») ne se coupe jamais au mauvais endroit.
alter table public.exposants
  add column if not exists responsable_prenom text check (char_length(responsable_prenom) <= 60),
  add column if not exists responsable_nom    text check (char_length(responsable_nom) <= 60);

-- Reprise : le premier mot est le prénom, le reste le nom (au mieux ; l'exposant corrige dans Mon profil)
update public.exposants
   set responsable_prenom = nullif(split_part(btrim(responsable), ' ', 1), ''),
       responsable_nom    = nullif(btrim(substr(btrim(responsable), char_length(split_part(btrim(responsable), ' ', 1)) + 1)), '')
 where responsable is not null and btrim(responsable) <> '' and responsable_prenom is null and responsable_nom is null;

-- L'exposant enregistre ses deux cases ; « responsable » est recomposé par la base, jamais l'inverse
do $$
declare
  v_def  text;
  v_neuf text;
  v_avant constant text := E'      responsable         = case when d ? ''responsable''         then public.texte_propre(d ->> ''responsable'', 120)         else responsable end,';
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  if position(v_avant in v_def) = 0 then
    raise exception 'prive.dossier_enregistrer : ligne « responsable » introuvable (texte de la fonction inattendu).';
  end if;
  v_neuf := replace(v_def, v_avant,
    E'      responsable_prenom  = case when d ? ''responsable_prenom''  then public.texte_propre(d ->> ''responsable_prenom'', 60)  else responsable_prenom end,\n'
    || E'      responsable_nom     = case when d ? ''responsable_nom''     then public.texte_propre(d ->> ''responsable_nom'', 60)     else responsable_nom end,\n'
    || E'      responsable         = case when d ? ''responsable_prenom'' or d ? ''responsable_nom''\n'
    || E'                                 then nullif(btrim(coalesce(public.texte_propre(d ->> ''responsable_prenom'', 60), '''') || '' '' || coalesce(public.texte_propre(d ->> ''responsable_nom'', 60), '''')), '''')\n'
    || E'                                 when d ? ''responsable'' then public.texte_propre(d ->> ''responsable'', 120)\n'
    || E'                                 else responsable end,');
  execute v_neuf;
end;
$$;
