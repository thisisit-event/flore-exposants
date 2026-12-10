-- FLORE 2027 · Espace exposant · Dossier sans envoi (décision de Morgan, 10/12/2026)
-- « On ne valide pas un dossier comme une validation : le dossier est rempli au fur et à mesure,
--   la validation c'est le paiement de 99 euros HT, et eux ont jusqu'à une date pour modifier. »
--
-- 1. Trois dates réglables par FLORE (parametres) :
--    date_paiement_emplacement (2027-01-01) : à partir de cette date, devis de l'emplacement, réglé par virement ;
--                                             c'est ce paiement (facture_ticket = 'payee') qui confirme la place.
--    date_options_figees       (2027-03-15) : options et stand définitif figés ce jour-là au soir, facture d'options ensuite.
--    date_fiche_figee          (2027-03-31) : la fiche reste modifiable par l'exposant jusqu'à ce jour inclus (heure de Paris),
--                                             ensuite lecture seule pour lui ; FLORE et le comité (écriture exposants) modifient toujours.
--    date_verrouillage (ancienne colonne) suit désormais date_options_figees (23h59, heure de Paris) : figer_prix_options et
--    les anciens écrans gardent un sens ; plus aucune règle ne la lit.
-- 2. Plus d'envoi ni de validation du dossier : la section « envoyer » disparaît, une modification ne change plus aucun statut.
--    Les colonnes statut_dossier, dossier_envoye_le, dossier_valide_le et dossier_valide_par restent (les supprimer casserait
--    les pages en ligne le temps du déploiement) mais plus aucune règle ni aucun écran n'en dépend : elles sont marquées obsolètes.
--    Statut principal : place à confirmer / place confirmée (facture_ticket = 'payee', date notée dans place_confirmee_le),
--    plus l'avancement calculé à l'écran.
-- 3. Fiche publique = dernière version validée par FLORE : la publication enregistre un instantané du contenu public
--    (fiche_publique, fiche_publique_le, fiche_publique_par). Les modifications suivantes de l'exposant n'y entrent qu'à la
--    publication suivante. Rien n'est ouvert à anon ici : la lecture publique reste à écrire (elle lira fiche_publique).
-- 4. Messages des exposants (demandes) : on ne clôt plus sans réponse écrite.
-- 5. Admins complets (table admins) : il en reste toujours au moins un ; ajouts et retraits notés dans le journal.

-- ===========================================================================
-- 1. Les trois dates
-- ===========================================================================
alter table public.parametres
  add column date_paiement_emplacement date not null default date '2027-01-01',
  add column date_options_figees       date not null default date '2027-03-15',
  add column date_fiche_figee          date not null default date '2027-03-31';

-- La date de verrouillage déjà réglée devient la date des options (par défaut, le 15 mars)
update public.parametres set date_options_figees = (date_verrouillage at time zone 'Europe/Paris')::date where id;

create or replace function prive.parametres_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (new.date_paiement_emplacement <= new.date_options_figees and new.date_options_figees <= new.date_fiche_figee) then
    raise exception 'Les trois dates doivent se suivre : paiement de l''emplacement, puis options figées, puis fiche figée.';
  end if;
  -- Ancienne colonne, gardée pour figer_prix_options et les anciens écrans : le soir des options figées
  new.date_verrouillage := ((new.date_options_figees + 1)::timestamp - interval '1 minute') at time zone 'Europe/Paris';
  return new;
end;
$$;
revoke execute on function prive.parametres_dates() from public, anon, authenticated;
create trigger parametres_dates before insert or update on public.parametres for each row execute function prive.parametres_dates();
update public.parametres set date_options_figees = date_options_figees where id;

comment on column public.parametres.date_verrouillage is
  'Obsolète depuis 20261210222000_dossier_sans_envoi : recopiée de date_options_figees (23h59, Paris). Lire date_options_figees et date_fiche_figee.';

-- Jour en cours à Paris, et « 31 mars » / « 1er avril » pour les messages
create or replace function prive.date_fr(p date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when extract(day from p) = 1 then '1er' else extract(day from p)::int::text end || ' ' ||
         (array['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'])[extract(month from p)::int]
$$;
revoke execute on function prive.date_fr(date) from public, anon, authenticated;

-- Fiche figée : après la date 3 (la fiche reste modifiable tout ce jour-là, heure de Paris).
-- Sert aussi aux règles Storage (envoi et suppression de fichiers par l'exposant).
create or replace function public.fiche_verrouillee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (now() at time zone 'Europe/Paris')::date > p.date_fiche_figee from public.parametres p where p.id), false)
$$;

-- Options et stand figés : après la date 2
create or replace function prive.options_figees()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (now() at time zone 'Europe/Paris')::date > p.date_options_figees from public.parametres p where p.id), false)
$$;
revoke execute on function prive.options_figees() from public, anon, authenticated;

-- ===========================================================================
-- 2. Exposants : place confirmée, instantané de la fiche publique, colonnes d'envoi obsolètes
-- ===========================================================================
alter table public.exposants
  add column place_confirmee_le timestamptz,
  add column fiche_publique     jsonb check (fiche_publique is null or (jsonb_typeof(fiche_publique) = 'object' and char_length(fiche_publique::text) <= 20000)),
  add column fiche_publique_le  timestamptz,
  add column fiche_publique_par text check (char_length(fiche_publique_par) <= 200);

comment on column public.exposants.statut_dossier     is 'Obsolète depuis 20261210222000_dossier_sans_envoi : plus d''envoi ni de validation. Statut = place confirmée (facture_ticket = payee).';
comment on column public.exposants.dossier_envoye_le  is 'Obsolète depuis 20261210222000_dossier_sans_envoi.';
comment on column public.exposants.dossier_valide_le  is 'Obsolète depuis 20261210222000_dossier_sans_envoi.';
comment on column public.exposants.dossier_valide_par is 'Obsolète depuis 20261210222000_dossier_sans_envoi.';
comment on column public.exposants.place_confirmee_le is 'Date du passage de facture_ticket à payee (paiement de l''emplacement reçu = place confirmée).';
comment on column public.exposants.fiche_publique     is 'Instantané du contenu public, pris à la publication par FLORE (fiche_publique_publier). Seule source de la future fiche sur le site.';

-- Contenu public d'une fiche : ce que le site FLORE pourra montrer (et rien d'autre)
create or replace function prive.contenu_public(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'slug', e.slug, 'nom', e.nom_affiche, 'espace', e.espace, 'ville', e.ville,
           'texte_court', e.texte_court, 'texte_long', e.texte_long,
           'instagram', e.instagram, 'facebook', e.facebook, 'tiktok', e.tiktok, 'site', e.site,
           'telephone', e.contact_public_tel, 'email', e.contact_public_email,
           'emplacement', e.numero_emplacement,
           -- Visuels seulement avec l'autorisation de l'exposant ; identifiants de documents (fichiers privés)
           'visuels', case when e.autorisation_visuels then (
              select coalesce(jsonb_agg(jsonb_build_object('type', d.type, 'document', d.id) order by d.type, d.cree_le, d.id), '[]'::jsonb)
                from public.documents d
               where d.exposant_id = e.id and d.type in ('logo', 'photo') and d.etat <> 'a_refaire')
             else '[]'::jsonb end)
    from public.exposants e
   where e.id = p_id
$$;
revoke execute on function prive.contenu_public(uuid) from public, anon, authenticated;

-- Remplace le trigger du dossier v2 : plus de validation ; place confirmée datée ; la fiche publique ne change
-- que par fiche_publique_publier() ou fiche_publique_retirer() (ou par Claude en SQL direct, sans compte connecté)
create or replace function prive.exposants_statut()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if new.facture_ticket is distinct from old.facture_ticket then
    new.place_confirmee_le := case when new.facture_ticket = 'payee' then now() end;
  end if;
  if (new.fiche_site_active is distinct from old.fiche_site_active
      or new.fiche_publique is distinct from old.fiche_publique
      or new.fiche_publique_le is distinct from old.fiche_publique_le
      or new.fiche_publique_par is distinct from old.fiche_publique_par)
     and coalesce(current_setting('flore.publication', true), '') <> 'oui'
     and public.email_connecte() is not null then
    raise exception 'La fiche sur le site FLORE se publie avec le bouton de publication : il enregistre la version validée par FLORE.' using errcode = '42501';
  end if;
  if new.fiche_site_active is distinct from old.fiche_site_active then
    new.fiche_site_le := now();
    new.fiche_site_par := v_qui;
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_statut() from public, anon, authenticated;

-- Fiches déjà activées (dossier v2) : leur instantané est pris maintenant, avec la date et l'auteur de l'activation
update public.exposants
   set fiche_publique = prive.contenu_public(id), fiche_publique_le = coalesce(fiche_site_le, now()), fiche_publique_par = fiche_site_par
 where fiche_site_active and fiche_publique is null;

-- Publier (ou mettre à jour) la fiche publique : instantané du contenu public, réservé à l'équipe qui peut modifier l'exposant
create or replace function public.fiche_publique_publier(p_exposant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(public.email_connecte(), 'claude');
  v_contenu jsonb;
begin
  if p_exposant_id is null or not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Action réservée à l''équipe FLORE qui suit cet exposant.' using errcode = '42501';
  end if;
  v_contenu := prive.contenu_public(p_exposant_id);
  if v_contenu is null then
    raise exception 'Cette structure n''existe plus.';
  end if;
  if v_contenu ->> 'nom' is null then
    raise exception 'Ajoutez au moins le nom affiché avant de publier la fiche.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.publication', 'oui', true);
  update public.exposants
     set fiche_site_active = true, fiche_publique = v_contenu, fiche_publique_le = now(), fiche_publique_par = v_qui
   where id = p_exposant_id;
  perform set_config('flore.publication', '', true);
  return jsonb_build_object('active', true, 'le', now(), 'modifiee', false);
end;
$$;

-- Retirer la fiche du site : l'instantané est gardé (historique), il n'est plus montré
create or replace function public.fiche_publique_retirer(p_exposant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_exposant_id is null or not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Action réservée à l''équipe FLORE qui suit cet exposant.' using errcode = '42501';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'claude'), true);
  perform set_config('flore.publication', 'oui', true);
  update public.exposants set fiche_site_active = false where id = p_exposant_id;
  perform set_config('flore.publication', '', true);
  return jsonb_build_object('active', false);
end;
$$;

-- Fiches en ligne modifiées depuis leur publication (pour le bouton « Mettre à jour la fiche publique »)
create or replace function public.fiches_publiques_modifiees()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.est_admin() then
    raise exception 'Action réservée à l''équipe FLORE.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(e.id order by e.id), '[]'::jsonb)
            from public.exposants e
           where e.fiche_site_active and e.fiche_publique is not null
             and prive.contenu_public(e.id) is distinct from e.fiche_publique);
end;
$$;

-- ===========================================================================
-- 3. Fiche (espace et vue FLORE) : les trois dates, ce qui est figé, la publication ; plus de statut d'envoi
-- ===========================================================================
create or replace function prive.fiche_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.exposants;
  p public.parametres;
  v_jour date := (now() at time zone 'Europe/Paris')::date;
begin
  -- Défense en profondeur : seulement l'exposant lui-même ou l'équipe
  if not (public.est_admin() or droits.peut('exposants', 'lecture', p_id::text) or public.mon_exposant_id() is not distinct from p_id) then
    return null;
  end if;
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select * into p from public.parametres where id;

  return jsonb_build_object(
    'exposant',
      to_jsonb(e) - 'etape' - 'couleur_conformite' - 'couleur_forcee' - 'membre_comite' - 'note_interne' - 'message_flore_par'
        - 'statut_dossier' - 'dossier_envoye_le' - 'dossier_valide_le' - 'dossier_valide_par'
        - 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par',
    'place_confirmee', e.facture_ticket = 'payee',
    'options_figees', v_jour > p.date_options_figees,
    'fiche_figee', v_jour > p.date_fiche_figee,
    'verrouille', v_jour > p.date_fiche_figee,
    'maintenant', now(),
    'publication', jsonb_build_object(
      'active', e.fiche_site_active,
      'le', e.fiche_publique_le,
      'modifiee', e.fiche_site_active and e.fiche_publique is not null and prive.contenu_public(p_id) is distinct from e.fiche_publique),
    'parametres', jsonb_build_object(
      'date_paiement_emplacement', p.date_paiement_emplacement,
      'date_options_figees', p.date_options_figees,
      'date_fiche_figee', p.date_fiche_figee,
      'date_verrouillage', p.date_verrouillage,
      'prix_ticket_ht', p.prix_ticket_ht,
      'tva', p.tva,
      'panneau_inclus', p.panneau_inclus,
      'texte_infos_pratiques', p.texte_infos_pratiques,
      'cgv_url', p.cgv_url,
      'annonce', p.annonce,
      'annonce_le', p.annonce_le,
      'edition', p.edition,
      'formulaire', p.formulaire),
    'catalogue', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', c.code, 'libelle', c.libelle, 'categorie', c.categorie,
               'prix_ht', c.prix_ht, 'unite', c.unite, 'quantite_max', c.quantite_max)
             order by c.ordre, c.code), '[]'::jsonb)
        from public.options_catalogue c
       where c.actif),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', o.option_code, 'libelle', c.libelle, 'categorie', c.categorie, 'unite', c.unite,
               'quantite', o.quantite, 'prix_ht', coalesce(o.prix_ht_fige, c.prix_ht))
             order by c.ordre, c.code), '[]'::jsonb)
        from public.exposant_options o
        join public.options_catalogue c on c.code = o.option_code
       where o.exposant_id = p_id),
    'produits', (
      select coalesce(jsonb_agg(to_jsonb(x) - 'exposant_id' order by x.ordre, x.cree_le), '[]'::jsonb)
        from public.produits x where x.exposant_id = p_id),
    'documents', (
      select coalesce(jsonb_agg(to_jsonb(d) - 'exposant_id' order by d.cree_le), '[]'::jsonb)
        from public.documents d where d.exposant_id = p_id),
    'demandes', (
      select coalesce(jsonb_agg(to_jsonb(m) - 'exposant_id' - 'repondu_par' order by m.cree_le desc), '[]'::jsonb)
        from public.demandes m where m.exposant_id = p_id),
    'contenus', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', t.cle, 'titre', t.titre, 'texte', t.texte, 'version', t.version, 'maj_le', t.maj_le)
             order by t.titre), '[]'::jsonb)
        from public.contenus t where t.statut = 'publie' and t.visible_exposant),
    'relances', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'section', r.section, 'message', r.message, 'le', r.le)
             order by r.le desc), '[]'::jsonb)
        from public.relances r where r.exposant_id = p_id and r.message is not null and r.traitee_le is null),
    'ressources', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'titre', x.titre, 'description', x.description, 'chemin', x.chemin, 'maj_le', x.maj_le)
             order by x.ordre, x.titre), '[]'::jsonb)
        from public.ressources x where x.visible_exposant)
  );
end;
$$;

-- ===========================================================================
-- 4. Enregistrement : fiche figée après la date 3, options et stand figés après la date 2 (exposant seulement) ;
-- plus d'envoi, plus de changement de statut. L'équipe (admin_enregistrer) n'est jamais limitée par les dates.
-- ===========================================================================
create or replace function prive.dossier_enregistrer(p_id uuid, p_section text, p_donnees jsonb, p_equipe boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := p_id;
  v_qui       text := case when p_equipe then coalesce(public.email_connecte(), 'claude') else 'exposant' end;
  v_cles      text[];
  v_stand     text[];
  v_cle       text;
  v_val       jsonb;
  v_reponses  jsonb;
  v_section   text;
  v_p         public.parametres;
  e           public.exposants;
  d           jsonb := p_donnees;
  v_item      jsonb;
  v_liste     jsonb;
  v_ids       uuid[] := '{}';
  v_prod_id   uuid;
  v_ordre     integer := 0;
  v_code      text;
  v_quantite  integer;
  v_cat       public.options_catalogue;
  v_type      text;
  v_chemin    text;
  v_nb        integer;
  v_max       integer;
  v_retour    jsonb := '{}'::jsonb;
  v_types     constant text[] := array['assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre'];
  v_allergenes constant text[] := array['gluten', 'crustaces', 'oeufs', 'poissons', 'arachides', 'soja', 'lait',
                                        'fruits_a_coque', 'celeri', 'moutarde', 'sesame', 'sulfites', 'lupin', 'mollusques'];
begin
  if v_id is null then
    raise exception 'Cette adresse n''est pas reconnue. Écrivez-nous à contact@flore-festival.fr.' using errcode = '42501';
  end if;
  select * into v_p from public.parametres where id;
  if not p_equipe and public.fiche_verrouillee() then
    raise exception 'Votre fiche est figée depuis le % : pour toute modification, écrivez-nous dans Mes demandes.', prive.date_fr(v_p.date_fiche_figee)
      using errcode = '42501';
  end if;
  if d is null or jsonb_typeof(d) <> 'object' then
    raise exception 'Données invalides.';
  end if;
  if char_length(d::text) > 100000 then
    raise exception 'Trop de données envoyées en une fois.';
  end if;
  if d ?| array['annonce', 'annonce_le', 'message_flore', 'message_flore_le', 'message_flore_par'] then
    raise exception 'L''annonce et le message de FLORE ne peuvent pas être modifiés depuis votre espace.' using errcode = '42501';
  end if;
  if p_section = 'envoyer' then
    raise exception 'Votre dossier s''enregistre au fur et à mesure : il n''y a rien à envoyer.';
  end if;

  -- Options et stand définitifs : figés après la date 2 pour l'exposant (les questions de la section « stand » aussi)
  if not p_equipe and prive.options_figees() then
    if p_section = 'options' then
      raise exception 'Vos options et votre stand sont figés depuis le % : pour tout changement, écrivez-nous dans Mes demandes.', prive.date_fr(v_p.date_options_figees)
        using errcode = '42501';
    end if;
    if p_section = 'dossier' and jsonb_typeof(d -> 'reponses') = 'object' then
      select coalesce(array_agg(f ->> 'id'), '{}') into v_stand
        from jsonb_array_elements(v_p.formulaire) f where f ->> 'section' = 'stand';
      if exists (select 1 from jsonb_object_keys(d -> 'reponses') k where k = any (v_stand)) then
        raise exception 'Vos options et votre stand sont figés depuis le % : pour tout changement, écrivez-nous dans Mes demandes.', prive.date_fr(v_p.date_options_figees)
          using errcode = '42501';
      end if;
    end if;
  end if;

  perform set_config('flore.qui', v_qui, true);
  select * into e from public.exposants where id = v_id for update;

  case p_section

  -- Informations de facturation et acceptation des CGV
  when 'identite' then
    update public.exposants set
      raison_sociale      = case when d ? 'raison_sociale'      then public.texte_propre(d ->> 'raison_sociale', 200)      else raison_sociale end,
      statut_juridique    = case when d ? 'statut_juridique'    then public.texte_propre(d ->> 'statut_juridique', 100)    else statut_juridique end,
      siret               = case when d ? 'siret'               then public.texte_propre(d ->> 'siret', 30)                else siret end,
      tva_intra           = case when d ? 'tva_intra'           then public.texte_propre(d ->> 'tva_intra', 30)            else tva_intra end,
      responsable         = case when d ? 'responsable'         then public.texte_propre(d ->> 'responsable', 120)         else responsable end,
      email               = case when d ? 'email'               then public.texte_propre(d ->> 'email', 200)               else email end,
      telephone           = case when d ? 'telephone'           then public.texte_propre(d ->> 'telephone', 30)            else telephone end,
      adresse_facturation = case when d ? 'adresse_facturation' then public.texte_propre(d ->> 'adresse_facturation', 500) else adresse_facturation end,
      ville               = case when d ? 'ville'               then public.texte_propre(d ->> 'ville', 120)               else ville end,
      cgv_acceptees       = case when d ? 'cgv_acceptees'       then coalesce((d ->> 'cgv_acceptees')::boolean, false)     else cgv_acceptees end
    where id = v_id;

  -- Communication
  when 'communication' then
    update public.exposants set
      nom_affiche = case when d ? 'nom_affiche' then public.texte_propre(d ->> 'nom_affiche', 120) else nom_affiche end,
      texte_court = case when d ? 'texte_court' then public.texte_propre(d ->> 'texte_court', 300) else texte_court end,
      texte_long  = case when d ? 'texte_long'  then public.texte_propre(d ->> 'texte_long', 800)  else texte_long end,
      instagram   = case when d ? 'instagram'   then public.texte_propre(d ->> 'instagram', 200)   else instagram end,
      site        = case when d ? 'site'        then public.texte_propre(d ->> 'site', 300)        else site end,
      facebook    = case when d ? 'facebook'    then public.texte_propre(d ->> 'facebook', 300)    else facebook end,
      tiktok      = case when d ? 'tiktok'      then public.texte_propre(d ->> 'tiktok', 200)      else tiktok end,
      contact_public_tel   = case when d ? 'contact_public_tel'   then public.texte_propre(d ->> 'contact_public_tel', 30)   else contact_public_tel end,
      contact_public_email = case when d ? 'contact_public_email' then public.texte_propre(d ->> 'contact_public_email', 200) else contact_public_email end,
      autorisation_visuels = case when d ? 'autorisation_visuels' then coalesce((d ->> 'autorisation_visuels')::boolean, false) else autorisation_visuels end
    where id = v_id;

  -- Options : la liste envoyée remplace la précédente
  when 'options' then
    v_liste := coalesce(d -> 'options', '[]'::jsonb);
    if jsonb_typeof(v_liste) <> 'array' or jsonb_array_length(v_liste) > 30 then
      raise exception 'Liste d''options invalide.';
    end if;
    delete from public.exposant_options where exposant_id = v_id;
    for v_item in select value from jsonb_array_elements(v_liste) loop
      v_code := v_item ->> 'code';
      v_quantite := coalesce((v_item ->> 'quantite')::integer, 1);
      select * into v_cat from public.options_catalogue c where c.code = v_code and c.actif;
      if not found then
        raise exception 'Cette option n''est pas disponible.';
      end if;
      if v_quantite < 1 or v_quantite > v_cat.quantite_max then
        raise exception 'Quantité impossible pour « % » (% au maximum).', v_cat.libelle, v_cat.quantite_max;
      end if;
      insert into public.exposant_options (exposant_id, option_code, quantite)
      values (v_id, v_code, v_quantite)
      on conflict (exposant_id, option_code) do update set quantite = excluded.quantite;
    end loop;
    if (select count(*) from public.exposant_options o join public.options_catalogue c on c.code = o.option_code
         where o.exposant_id = v_id and c.categorie = 'electricite') > 1 then
      raise exception 'Choisissez une seule puissance électrique.';
    end if;
    if (select count(*) from public.exposant_options o join public.options_catalogue c on c.code = o.option_code
         where o.exposant_id = v_id and c.categorie = 'eau') > 1 then
      raise exception 'Choisissez un seul point d''eau.';
    end if;

  -- Produits : la liste envoyée remplace la précédente
  when 'produits' then
    update public.exposants set
      atelier_partage          = case when d ? 'atelier_partage' then (d ->> 'atelier_partage')::boolean else atelier_partage end,
      analyse_ou_certification = case when d ? 'analyse_ou_certification' then coalesce((d ->> 'analyse_ou_certification')::boolean, false) else analyse_ou_certification end,
      declaration_honneur      = case when d ? 'declaration_honneur' then coalesce((d ->> 'declaration_honneur')::boolean, false) else declaration_honneur end,
      declaration_le           = case
                                   when d ? 'declaration_honneur' and coalesce((d ->> 'declaration_honneur')::boolean, false)
                                        then case when declaration_honneur then declaration_le else now() end
                                   when d ? 'declaration_honneur' then null
                                   else declaration_le end
    where id = v_id;

    if d ? 'produits' then
      v_liste := d -> 'produits';
      if jsonb_typeof(v_liste) <> 'array' or jsonb_array_length(v_liste) > 100 then
        raise exception 'Liste de produits invalide (100 produits au maximum).';
      end if;

      -- Identifiants conservés (seulement ceux qui appartiennent à cet exposant)
      select coalesce(array_agg(x.id), '{}') into v_ids
        from public.produits x
       where x.exposant_id = v_id
         and x.id::text in (select value ->> 'id' from jsonb_array_elements(v_liste) where value ? 'id');
      delete from public.produits x where x.exposant_id = v_id and not (x.id = any (v_ids));

      for v_item in select value from jsonb_array_elements(v_liste) loop
        v_ordre := v_ordre + 1;
        if public.texte_propre(v_item ->> 'nom', 120) is null then
          raise exception 'Chaque produit doit avoir un nom.';
        end if;
        if (v_item ->> 'source') is not null and (v_item ->> 'source') not in ('certifie_afdiag', 'emballe_mention', 'fait_maison') then
          raise exception 'Provenance de produit invalide.';
        end if;
        if exists (select 1 from jsonb_array_elements_text(coalesce(v_item -> 'allergenes', '[]'::jsonb)) a
                    where not (a = any (v_allergenes))) then
          raise exception 'Allergène inconnu.';
        end if;

        v_prod_id := case when (v_item ->> 'id') is not null and (v_item ->> 'id')::uuid = any (v_ids)
                          then (v_item ->> 'id')::uuid end;
        if v_prod_id is null then
          insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, vegan, source, allergenes, frais, ordre, composition, prix_public, format_mini)
          values (v_id,
                  public.texte_propre(v_item ->> 'nom', 120),
                  coalesce((v_item ->> 'sans_gluten')::boolean, false),
                  coalesce((v_item ->> 'sans_lactose')::boolean, false),
                  coalesce((v_item ->> 'vegan')::boolean, false),
                  v_item ->> 'source',
                  coalesce(array(select distinct jsonb_array_elements_text(coalesce(v_item -> 'allergenes', '[]'::jsonb))), '{}'),
                  coalesce((v_item ->> 'frais')::boolean, false),
                  v_ordre,
                  public.texte_propre(v_item ->> 'composition', 2000),
                  case when nullif(v_item ->> 'prix_public', '') is null then null else round(greatest(0, least(9999, (v_item ->> 'prix_public')::numeric)), 2) end,
                  coalesce((v_item ->> 'format_mini')::boolean, false));
        else
          update public.produits set
            nom          = public.texte_propre(v_item ->> 'nom', 120),
            sans_gluten  = coalesce((v_item ->> 'sans_gluten')::boolean, false),
            sans_lactose = coalesce((v_item ->> 'sans_lactose')::boolean, false),
            vegan        = coalesce((v_item ->> 'vegan')::boolean, false),
            source       = v_item ->> 'source',
            allergenes   = coalesce(array(select distinct jsonb_array_elements_text(coalesce(v_item -> 'allergenes', '[]'::jsonb))), '{}'),
            frais        = coalesce((v_item ->> 'frais')::boolean, false),
            ordre        = v_ordre,
            composition  = public.texte_propre(v_item ->> 'composition', 2000),
            prix_public  = case when nullif(v_item ->> 'prix_public', '') is null then null else round(greatest(0, least(9999, (v_item ->> 'prix_public')::numeric)), 2) end,
            format_mini  = coalesce((v_item ->> 'format_mini')::boolean, false)
          where id = v_prod_id and exposant_id = v_id;
        end if;
      end loop;
    end if;

    -- Règle bloquante (CONSIGNES.md, section 7.4)
    select * into e from public.exposants where id = v_id;
    if coalesce(e.atelier_partage, false) and not e.analyse_ou_certification
       and exists (select 1 from public.produits x where x.exposant_id = v_id and x.sans_gluten) then
      raise exception 'Avec un atelier partagé, ce produit ne peut pas être annoncé sans gluten, sauf analyse ou certification.';
    end if;

  -- Logistique
  when 'logistique' then
    if d ? 'equipe' then
      if jsonb_typeof(d -> 'equipe') <> 'array' or jsonb_array_length(d -> 'equipe') > 4 then
        raise exception 'L''équipe compte 4 personnes au maximum.';
      end if;
      select coalesce(jsonb_agg(jsonb_build_object(
               'prenom', public.texte_propre(value ->> 'prenom', 80),
               'nom', public.texte_propre(value ->> 'nom', 80))), '[]'::jsonb)
        into v_liste
        from jsonb_array_elements(d -> 'equipe')
       where public.texte_propre(value ->> 'prenom', 80) is not null or public.texte_propre(value ->> 'nom', 80) is not null;
      update public.exposants set equipe = v_liste where id = v_id;
    end if;
    if d ? 'vehicules' then
      if jsonb_typeof(d -> 'vehicules') <> 'array' or jsonb_array_length(d -> 'vehicules') > 2 then
        raise exception 'Deux véhicules au maximum.';
      end if;
      select coalesce(jsonb_agg(jsonb_build_object(
               'type', public.texte_propre(value ->> 'type', 80),
               'plaque', upper(public.texte_propre(value ->> 'plaque', 20)))), '[]'::jsonb)
        into v_liste
        from jsonb_array_elements(d -> 'vehicules')
       where public.texte_propre(value ->> 'type', 80) is not null or public.texte_propre(value ->> 'plaque', 20) is not null;
      update public.exposants set vehicules = v_liste where id = v_id;
    end if;
    if d ? 'arrivee' and (d ->> 'arrivee') is not null and (d ->> 'arrivee') not in ('vendredi_14_18', 'samedi_7_9') then
      raise exception 'Créneau d''arrivée invalide.';
    end if;
    update public.exposants set
      materiel_apporte      = case when d ? 'materiel_apporte'      then public.texte_propre(d ->> 'materiel_apporte', 2000)    else materiel_apporte end,
      arrivee               = case when d ? 'arrivee'               then nullif(d ->> 'arrivee', '')                            else arrivee end,
      heure_arrivee_precise = case when d ? 'heure_arrivee_precise' then public.texte_propre(d ->> 'heure_arrivee_precise', 100) else heure_arrivee_precise end,
      tel_jour_j            = case when d ? 'tel_jour_j'            then public.texte_propre(d ->> 'tel_jour_j', 30)            else tel_jour_j end
    where id = v_id;

  -- Fichier déjà envoyé dans Storage : on l'enregistre
  when 'document_ajouter' then
    v_type   := d ->> 'type';
    v_chemin := d ->> 'chemin';
    if not (v_type = any (v_types)) then
      raise exception 'Type de document invalide.';
    end if;
    if v_chemin is null or v_chemin not like (v_id::text || '/' || v_type || '/%') or position('..' in v_chemin) > 0 then
      raise exception 'Emplacement de fichier invalide.';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'exposants' and o.name = v_chemin) then
      raise exception 'Le fichier n''a pas été reçu. Réessayez.';
    end if;
    v_max := case v_type when 'logo' then 1 when 'photo' then 4 when 'presentoir' then 2
                         when 'etiquette' then 40 else 5 end;
    select count(*) into v_nb from public.documents x where x.exposant_id = v_id and x.type = v_type;
    if v_nb >= v_max then
      raise exception 'Vous avez atteint le nombre maximum de fichiers pour cette rubrique (%). Supprimez-en un avant d''en ajouter.', v_max;
    end if;
    insert into public.documents (exposant_id, type, chemin, nom_original, taille, format)
    values (v_id, v_type, v_chemin,
            public.texte_propre(d ->> 'nom_original', 300),
            nullif(d ->> 'taille', '')::bigint,
            public.texte_propre(d ->> 'format', 100))
    returning jsonb_build_object('document_id', id) into v_retour;

  -- Supprime un document (sauf s'il a été validé par FLORE). Le navigateur supprime ensuite le fichier.
  when 'document_supprimer' then
    delete from public.documents x
     where x.id = (d ->> 'id')::uuid and x.exposant_id = v_id and x.etat <> 'valide'
    returning jsonb_build_object('chemin', x.chemin) into v_retour;
    if v_retour is null then
      raise exception 'Ce document ne peut pas être supprimé. S''il a été validé, faites une demande.';
    end if;

  -- Réponses au formulaire de l'édition (parametres.formulaire) : seuls les champs déclarés sont acceptés
  when 'dossier' then
    v_reponses := coalesce(d -> 'reponses', '{}'::jsonb);
    if jsonb_typeof(v_reponses) <> 'object' then
      raise exception 'Réponses invalides.';
    end if;
    select coalesce(array_agg(f ->> 'id'), '{}') into v_cles
      from jsonb_array_elements(v_p.formulaire) f;
    v_liste := e.dossier;
    for v_cle, v_val in select key, value from jsonb_each(v_reponses) loop
      if not (v_cle = any (v_cles)) then
        raise exception 'Question inconnue : %.', v_cle;
      end if;
      if v_val is null or jsonb_typeof(v_val) = 'null' or v_val = '""'::jsonb then
        v_liste := v_liste - v_cle;
      elsif jsonb_typeof(v_val) = 'string' then
        v_liste := v_liste || jsonb_build_object(v_cle, public.texte_propre(v_val #>> '{}', 2000));
      elsif jsonb_typeof(v_val) in ('boolean', 'number') then
        v_liste := v_liste || jsonb_build_object(v_cle, v_val);
      elsif jsonb_typeof(v_val) = 'array' then
        if jsonb_array_length(v_val) > 40 then
          raise exception 'Trop d''éléments pour « % » (40 au maximum).', v_cle;
        end if;
        if exists (select 1 from jsonb_array_elements(v_val) x
                    where not (jsonb_typeof(x) in ('string', 'number', 'boolean')
                               or (jsonb_typeof(x) = 'object'
                                   and (select count(*) from jsonb_each(x)) <= 8
                                   and not exists (select 1 from jsonb_each(x) y where jsonb_typeof(y.value) not in ('string', 'number', 'boolean', 'null'))))
                       or char_length(x::text) > 600) then
          raise exception 'Réponse invalide pour « % ».', v_cle;
        end if;
        v_liste := v_liste || jsonb_build_object(v_cle, v_val);
      else
        raise exception 'Réponse invalide pour « % ».', v_cle;
      end if;
    end loop;
    if char_length(v_liste::text) > 100000 then
      raise exception 'Dossier trop volumineux.';
    end if;
    update public.exposants set dossier = v_liste where id = v_id;

  else
    raise exception 'Section inconnue.';
  end case;

  if not p_equipe then
    -- Les demandes de FLORE sur cette section sont considérées comme traitées
    v_section := case p_section when 'identite' then 'coordonnees'
                                when 'document_ajouter' then 'documents' when 'document_supprimer' then 'documents'
                                when 'dossier' then coalesce(d ->> 'section', 'general')
                                else p_section end;
    update public.relances set traitee_le = now()
     where exposant_id = v_id and traitee_le is null and message is not null and section = v_section;
  end if;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, v_qui, 'enregistrement', p_section, d);

  return jsonb_build_object('fiche', prive.fiche_json(v_id)) || coalesce(v_retour, '{}'::jsonb);
end;
$$;
revoke execute on function prive.dossier_enregistrer(uuid, text, jsonb, boolean) from public, anon, authenticated;

-- L'équipe, au nom de l'exposant : jamais limitée par les dates, chaque enregistrement porte son e-mail
create or replace function public.admin_enregistrer(p_exposant_id uuid, p_section text, p_donnees jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_exposant_id is null or not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Action réservée à l''équipe FLORE qui suit cet exposant.' using errcode = '42501';
  end if;
  return prive.dossier_enregistrer(p_exposant_id, p_section, p_donnees, true);
end;
$$;

-- ===========================================================================
-- 5. Messages des exposants : pas de clôture sans réponse écrite
-- ===========================================================================
create or replace function prive.demandes_reponse_requise()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.statut = 'repondue' and nullif(btrim(coalesce(new.reponse, '')), '') is null
     and (new.statut is distinct from old.statut or new.reponse is distinct from old.reponse) then
    raise exception 'Écrivez une réponse avant de clore ce message : elle s''affiche dans l''espace de l''exposant.';
  end if;
  return new;
end;
$$;
revoke execute on function prive.demandes_reponse_requise() from public, anon, authenticated;
create trigger demandes_reponse_requise before update on public.demandes for each row execute function prive.demandes_reponse_requise();

-- ===========================================================================
-- 6. Admins complets : jamais zéro, et chaque changement au journal (lu par l'admin complet seulement)
-- ===========================================================================
create or replace function prive.admins_garder_un()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and not exists (select 1 from public.admins a where a.role = 'admin' and a.email <> old.email) then
    raise exception 'Il doit toujours rester au moins un admin complet.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function prive.admins_garder_un() from public, anon, authenticated;
create trigger admins_garder_un before update or delete on public.admins for each row execute function prive.admins_garder_un();
create trigger admins_journal after insert or update or delete on public.admins for each row execute function droits.journaliser();
create policy journal_admins_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') <> 'admins');

-- ===========================================================================
-- 7. Droits : rien pour anon ; les nouvelles fonctions appelables par les comptes connectés (la base vérifie qui)
-- ===========================================================================
revoke execute on function public.fiche_publique_publier(uuid), public.fiche_publique_retirer(uuid), public.fiches_publiques_modifiees()
  from public, anon;
grant execute on function public.fiche_publique_publier(uuid), public.fiche_publique_retirer(uuid), public.fiches_publiques_modifiees()
  to authenticated;
