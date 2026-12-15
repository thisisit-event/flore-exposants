-- FLORE 2027 · Espace équipe, refonte (demande de Morgan du 15/12/2026) : « même principe que l'espace exposant,
-- pas une plateforme de salariés ». Ce qui s'ajoute en base :
--
--   1. Envies de missions : la liste fermée des missions souhaitées s'élargit (billetterie et contrôle, Jardin des
--      Saveurs, scène et technique, démontage du samedi soir, presse et photo). Les anciennes valeurs restent.
--      Le bénévole choisit ses envies dans son espace (membre_envies), avec un mot facultatif ; le QG les lit dans
--      personnes.missions (déjà lu par l'Organigramme) et personnes_profils.envies_note (écriture équipes, comme
--      le reste de la fiche).
--   2. Infos de l'espace équipe réglées depuis le QG (parametres.benevole_infos) : accueil des bénévoles, repas,
--      contreparties. Vides tant que Morgan ne les a pas écrites : l'espace affiche « À venir », rien n'est inventé.
--      Écriture par benevole_infos_regler (écriture de la rubrique equipes ou admin complet).
--   3. benevole_espace_lire rend en plus : envies_note, les infos de l'espace, le prénom, l'initiale et le
--      téléphone du responsable de SON équipe (pour le joindre le jour J) et le nombre de membres de l'équipe.
--
-- Aucun nouveau droit pour le comité ni pour personne : un membre ne lit et n'écrit que sa fiche, par des fonctions.
-- Rien pour anon. Aucun e-mail. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Envies de missions
-- ===========================================================================
create or replace function droits.equipes_missions_liste()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['installation', 'accueil', 'billetterie', 'information', 'bars', 'jardin', 'technique', 'coulisses',
               'logistique', 'proprete', 'photo', 'demontage', 'indifferent']::text[]
$$;

alter table public.personnes_profils
  add column if not exists envies_note text check (char_length(envies_note) <= 300);

create or replace function public.membre_envies(p_missions text[], p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_m  text[] := coalesce(p_missions, '{}');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if cardinality(v_m) > 13 or not (v_m <@ droits.equipes_missions_liste()) then
    raise exception 'Mission inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  update public.personnes set missions = v_m where id = v_id;
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils set envies_note = droits.texte_court(p_note, 300, 'Ton mot') where personne_id = v_id;
  return jsonb_build_object('ok', true, 'missions', (select p.missions from public.personnes p where p.id = v_id));
end;
$$;

-- ===========================================================================
-- 2. Infos de l'espace équipe (réglées par le QG)
-- ===========================================================================
alter table public.parametres
  add column if not exists benevole_infos jsonb not null default '{}'::jsonb
    check (jsonb_typeof(benevole_infos) = 'object' and octet_length(benevole_infos::text) <= 8000);
comment on column public.parametres.benevole_infos is
  'Espace équipe : { accueil, repas, contreparties: [..] } écrits par le QG (benevole_infos_regler). Vide : « À venir » dans l''espace.';

create or replace function public.benevole_infos_regler(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c  jsonb := coalesce(p -> 'contreparties', '[]'::jsonb);
  v_l  text[] := '{}';
  v_x  text;
  v_i  jsonb;
begin
  if not (public.peut('equipes', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Infos illisibles.' using errcode = '22023'; end if;
  if jsonb_typeof(v_c) is distinct from 'array' or jsonb_array_length(v_c) > 8 then
    raise exception 'Contreparties : 8 au plus.' using errcode = '22023';
  end if;
  for v_x in select jsonb_array_elements_text(v_c) loop
    v_x := droits.texte_court(v_x, 160, 'Contrepartie');
    if v_x is not null then v_l := v_l || v_x; end if;
  end loop;
  v_i := jsonb_strip_nulls(jsonb_build_object(
    'accueil', droits.texte_court(p ->> 'accueil', 600, 'Accueil des bénévoles'),
    'repas', droits.texte_court(p ->> 'repas', 400, 'Repas'),
    'contreparties', case when cardinality(v_l) > 0 then to_jsonb(v_l) end,
    'maj_le', now(),
    'maj_par', coalesce(public.email_connecte(), 'claude')));
  update public.parametres set benevole_infos = v_i where id;
  return v_i;
end;
$$;

-- ===========================================================================
-- 3. L'espace : lire sa fiche, ses envies, les infos et le contact de son responsable
-- ===========================================================================
create or replace function public.benevole_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_p  public.personnes;
  v_c  public.personnes_coordonnees;
  v_f  public.personnes_profils;
  v_e  public.equipes;
  v_r  public.personnes;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.personnes where id = v_id;
  select * into v_c from public.personnes_coordonnees where personne_id = v_id;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  select * into v_e from public.equipes where id = v_p.equipe_id;
  if v_e.id is not null then
    select * into v_r from public.personnes where id = v_e.responsable_id and statut = 'accepte';
  end if;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'benevole' and cible = v_id::text and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('id', v_p.id, 'prenom', v_p.prenom, 'nom', v_p.nom, 'type', v_p.type, 'statut', v_p.statut, 'statut_le', v_p.statut_le,
                              'depuis', v_p.cree_le, 'creneaux', v_p.creneaux, 'missions', v_p.missions, 'taille', v_p.taille,
                              'competences', v_p.competences, 'majeur', v_p.majeur, 'telephone', v_c.telephone, 'ville', v_c.ville,
                              'fonction', v_f.fonction_affichee),
    'fiche', jsonb_build_object('photo', v_f.photo_path, 'date_naissance', v_f.date_naissance, 'urgence_nom', v_f.urgence_nom,
                                'urgence_tel', v_f.urgence_tel, 'regime', v_f.regime, 'allergies', v_f.allergies, 'instagram', v_f.instagram,
                                'image_nom', v_f.image_nom, 'image_photo', v_f.image_photo, 'image_metier', v_f.image_metier,
                                'image_instagram', v_f.image_instagram, 'image_signee_le', v_f.image_signee_le, 'envies_note', v_f.envies_note),
    'convention', jsonb_build_object('version', (select x.convention_benevole_version from public.parametres x limit 1),
                                     'signee_version', v_f.convention_version, 'signee_le', v_f.convention_signee_le,
                                     'nom', v_f.convention_nom, 'parent', v_f.convention_parent),
    'dispos', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour, 'debut', to_char(d.debut, 'HH24:MI'), 'fin', to_char(d.fin, 'HH24:MI'), 'note', d.note)
                                         order by d.jour, d.debut)
                          from public.personnes_dispos d where d.personne_id = v_id), '[]'::jsonb),
    'equipe', case when v_e.id is null then null else jsonb_build_object('nom', v_e.nom, 'mission', v_e.mission, 'canal', v_e.canal,
              'responsable', v_r.prenom,
              'responsable_initiale', case when v_r.id is not null then left(coalesce(v_r.nom, ''), 1) end,
              'responsable_tel', case when v_r.id is not null and v_r.id <> v_id then (select k.telephone from public.personnes_coordonnees k where k.personne_id = v_r.id) end,
              'moi_responsable', v_r.id = v_id,
              'membres', (select count(*) from public.personnes m where m.equipe_id = v_e.id and m.statut = 'accepte')) end,
    'postes', coalesce((
      select jsonb_agg(jsonb_build_object('nom', po.nom, 'jour', po.jour, 'debut', to_char(po.debut, 'HH24:MI'), 'fin', to_char(po.fin, 'HH24:MI'),
                                          'espace', po.espace, 'lieu', po.lieu, 'mission', po.mission, 'materiel', po.materiel, 'cle', po.cle,
                                          'equipe', (select e.nom from public.equipes e where e.id = po.equipe_id),
                                          'hors', droits.hors_dispos(v_id, po.jour, po.debut, po.fin))
                       order by case po.jour when 'vendredi' then 1 when 'samedi' then 2 else 3 end, po.debut)
        from public.affectations a join public.postes po on po.id = a.poste_id where a.personne_id = v_id), '[]'::jsonb),
    'infos', coalesce((select x.benevole_infos - 'maj_par' from public.parametres x limit 1), '{}'::jsonb),
    'messages', droits.espace_fil('benevole', v_id::text));
end;
$$;

-- ===========================================================================
-- 4. Droits d'exécution
-- ===========================================================================
revoke execute on function public.membre_envies(text[], text), public.benevole_infos_regler(jsonb), public.benevole_espace_lire() from public, anon;
grant execute on function public.membre_envies(text[], text), public.benevole_infos_regler(jsonb), public.benevole_espace_lire() to authenticated;
