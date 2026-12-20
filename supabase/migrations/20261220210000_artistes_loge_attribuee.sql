-- Loge attribuée à un artiste : le numéro de la loge sur le plan (emplacements de type « loge », A-L1, A-L2…).
--
-- Jusqu'ici, la colonne texte « loge » de artistes_logistique servait aux deux : ce que l'artiste demande
-- (« privée, fermant à clé, avec miroir ») et la loge qu'on lui donne. Le plan 3D du QG en tirait un numéro au
-- hasard du texte (« 3 personnes » donnait la loge 3). On sépare : « loge » reste la demande de l'artiste,
-- « loge_num » est la loge attribuée, choisie dans la liste des loges du plan en vigueur.
--
-- Règles :
--   loge_num   null (pas encore attribuée) ou le numéro d'un emplacement de type « loge » qui existe ;
--              écrit en majuscules, espaces retirés ; mêmes droits que le reste de la logistique (RLS inchangée).
--   Deux artistes peuvent partager une loge (plateau partagé, duo) : pas d'unicité imposée, le plan les montre ensemble.
--   Si le plan republié retire une loge, l'attribution reste écrite et l'écran la signale (rien n'est effacé en silence).

alter table public.artistes_logistique
  add column loge_num text check (loge_num ~ '^[A-Z0-9][A-Z0-9-]{0,29}$');

comment on column public.artistes_logistique.loge is 'Ce que l''artiste demande pour sa loge (texte libre).';
comment on column public.artistes_logistique.loge_num is 'Loge attribuée : numéro d''un emplacement de type loge (plan en vigueur).';

-- security definer : le chargé des artistes ne lit pas forcément le plan (rubrique « plan ») ; la fonction
-- vérifie seulement qu'une loge de ce numéro existe, sans rien renvoyer du plan.
create or replace function droits.artistes_logistique_loge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.loge_num := nullif(upper(regexp_replace(coalesce(new.loge_num, ''), '\s', '', 'g')), '');
  if new.loge_num is not null
     and (tg_op = 'INSERT' or new.loge_num is distinct from old.loge_num)
     and not exists (select 1 from public.emplacements e where e.num = new.loge_num and e.type = 'loge') then
    raise exception 'Cette loge n''existe pas sur le plan : choisissez une loge du plan en vigueur.' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function droits.artistes_logistique_loge() from public;

-- Nom en « artistes_logistique_b… » : les déclencheurs « before » passent par ordre alphabétique,
-- celui-ci après artistes_logistique_a_controler et avant artistes_logistique_avant (socle).
create trigger artistes_logistique_b_loge before insert or update on public.artistes_logistique
  for each row execute function droits.artistes_logistique_loge();

create index artistes_logistique_loge_num on public.artistes_logistique (loge_num) where loge_num is not null;
