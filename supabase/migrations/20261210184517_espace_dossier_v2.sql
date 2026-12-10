-- FLORE 2027 · Espace exposant · Dossier v2
-- Statut du dossier (incomplet, envoyé, à corriger, validé), formulaire de l'édition rangé en base
-- (parametres.formulaire : les questions changent d'une année à l'autre sans migration),
-- composition et prix des produits, demandes de FLORE par section visibles de l'exposant,
-- saisie par l'équipe au nom de l'exposant (tracée dans le journal), interrupteur de fiche publique (validé seulement),
-- ressources à lire (dossier, guide) et archives par édition.

-- ===========================================================================
-- 1. Édition et formulaire de l'année
-- ===========================================================================
alter table public.parametres add column edition integer not null default 2027;
alter table public.parametres add column formulaire jsonb not null default '[]'::jsonb;
alter table public.parametres add constraint parametres_formulaire_liste check (jsonb_typeof(formulaire) = 'array');

-- ===========================================================================
-- 2. Exposants : dossier, statut, fiche publique, réseaux et contact public
-- ===========================================================================
alter table public.exposants
  add column dossier               jsonb not null default '{}'::jsonb,
  add column statut_dossier        text not null default 'incomplet'
                                   check (statut_dossier in ('incomplet', 'envoye', 'a_corriger', 'valide')),
  add column dossier_envoye_le     timestamptz,
  add column dossier_valide_le     timestamptz,
  add column dossier_valide_par    text,
  add column fiche_site_active     boolean not null default false,
  add column fiche_site_le         timestamptz,
  add column fiche_site_par        text,
  add column tiktok                text check (char_length(tiktok) <= 200),
  add column contact_public_tel    text check (char_length(contact_public_tel) <= 30),
  add column contact_public_email  text check (char_length(contact_public_email) <= 200),
  add column autorisation_visuels  boolean not null default false;
alter table public.exposants add constraint exposants_dossier_objet check (jsonb_typeof(dossier) = 'object' and char_length(dossier::text) <= 100000);

-- Validation et mise en ligne : date et auteur notés par la base ; la fiche ne passe en ligne qu'un dossier validé
create or replace function prive.exposants_statut()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if new.statut_dossier is distinct from old.statut_dossier and new.statut_dossier = 'valide' then
    new.dossier_valide_le := now();
    new.dossier_valide_par := v_qui;
  end if;
  if new.fiche_site_active is distinct from old.fiche_site_active then
    if new.fiche_site_active and new.statut_dossier <> 'valide' then
      raise exception 'Validez le dossier avant de mettre la fiche en ligne.';
    end if;
    new.fiche_site_le := now();
    new.fiche_site_par := v_qui;
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_statut() from public;
create trigger exposants_statut before update on public.exposants for each row execute function prive.exposants_statut();

-- ===========================================================================
-- 3. Produits : composition (allergènes en majuscules), prix public, format mini
-- ===========================================================================
alter table public.produits
  add column composition text check (char_length(composition) <= 2000),
  add column prix_public numeric(7,2) check (prix_public >= 0),
  add column format_mini boolean not null default false;

-- ===========================================================================
-- 4. Demandes de FLORE par section : message lu par l'exposant, traité quand il enregistre la section
-- ===========================================================================
alter table public.relances
  add column section    text check (section in ('stand', 'coordonnees', 'communication', 'produits', 'documents', 'logistique', 'options', 'general')),
  add column message    text check (char_length(message) <= 2000),
  add column traitee_le timestamptz;
-- Le comité qui peut modifier un exposant peut aussi lui faire une demande et la clore
create policy relances_ajout_ecriture on public.relances for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy relances_maj_ecriture   on public.relances for update to authenticated
  using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));
grant update (traitee_le, message) on public.relances to authenticated;

-- ===========================================================================
-- 5. Ressources à lire dans l'espace (dossier exposant, guide) : bucket privé, lecture par les exposants
-- ===========================================================================
create table public.ressources (
  id               uuid primary key default gen_random_uuid(),
  titre            text not null check (char_length(titre) <= 200),
  description      text check (char_length(description) <= 1000),
  chemin           text not null unique check (char_length(chemin) <= 300),
  visible_exposant boolean not null default false,
  ordre            integer not null default 0,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now()
);
alter table public.ressources enable row level security;
create policy ressources_lecture_admin on public.ressources for select to authenticated using (public.est_admin());
create policy ressources_gestion_admin on public.ressources for all to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());
grant select, insert, update, delete on public.ressources to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ressources', 'ressources', false, 31457280, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function droits.ressource_lisible(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.ressources r where r.chemin = p_chemin and r.visible_exposant)
$$;
revoke execute on function droits.ressource_lisible(text) from public, anon;
grant execute on function droits.ressource_lisible(text) to authenticated;

create policy "flore_ressources_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'ressources' and (public.est_admin() or (public.mon_exposant_id() is not null and droits.ressource_lisible(name))));
create policy "flore_ressources_gestion"
  on storage.objects for all to authenticated
  using (bucket_id = 'ressources' and public.est_admin_complet())
  with check (bucket_id = 'ressources' and public.est_admin_complet());

create or replace function droits.uuid_ou_null(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;
revoke execute on function droits.uuid_ou_null(text) from public, anon;
grant execute on function droits.uuid_ou_null(text) to authenticated;

-- ===========================================================================
-- 6. L'équipe dépose des fichiers au nom de l'exposant (même rubriques, même dossier)
-- ===========================================================================
create policy "flore_equipe_envoie_pour_exposant"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre')
    and public.peut_modifier_exposant(droits.uuid_ou_null((storage.foldername(name))[1]))
  );
create policy "flore_equipe_supprime_pour_exposant"
  on storage.objects for delete to authenticated
  using (bucket_id = 'exposants' and public.peut_modifier_exposant(droits.uuid_ou_null((storage.foldername(name))[1])));

-- ===========================================================================
-- 8. Archives par édition (avant de rouvrir les dossiers l'année suivante)
-- ===========================================================================
create table public.dossiers_archives (
  id          uuid primary key default gen_random_uuid(),
  exposant_id uuid not null references public.exposants (id) on delete cascade,
  edition     integer not null,
  fiche       jsonb not null,
  archive_le  timestamptz not null default now(),
  archive_par text,
  unique (exposant_id, edition)
);
alter table public.dossiers_archives enable row level security;
create policy archives_lecture_admin on public.dossiers_archives for select to authenticated using (public.est_admin());
create policy archives_ajout_admin   on public.dossiers_archives for insert to authenticated with check (public.est_admin_complet());
grant select, insert on public.dossiers_archives to authenticated;

-- ===========================================================================
-- 9. Fiche complète (exposant ou équipe) et enregistrement commun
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
        - 'dossier_valide_par' - 'fiche_site_par',
    'verrouille', now() > p.date_verrouillage,
    'maintenant', now(),
    'parametres', jsonb_build_object(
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
  v_cle       text;
  v_val       jsonb;
  v_reponses  jsonb;
  v_section   text;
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
  if not p_equipe and public.fiche_verrouillee() then
    raise exception 'Votre fiche est verrouillée. Pour toute modification, faites une demande.' using errcode = '42501';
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
      from public.parametres p, jsonb_array_elements(p.formulaire) f where p.id;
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

  -- L'exposant envoie son dossier pour validation (ou le renvoie après correction)
  when 'envoyer' then
    if e.statut_dossier in ('incomplet', 'a_corriger') then
      update public.exposants set statut_dossier = 'envoye', dossier_envoye_le = now() where id = v_id;
    end if;

  else
    raise exception 'Section inconnue.';
  end case;

  if not p_equipe then
    -- Une modification après validation repasse le dossier « à revoir »
    if p_section not in ('envoyer') then
      update public.exposants set statut_dossier = 'envoye', dossier_envoye_le = now()
       where id = v_id and statut_dossier = 'valide';
    end if;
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

-- L'exposant connecté
create or replace function public.espace_enregistrer(p_section text, p_donnees jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return prive.dossier_enregistrer(public.mon_exposant_id(), p_section, p_donnees, false);
end;
$$;

-- L'équipe, au nom de l'exposant (même après le verrouillage) : chaque enregistrement porte son e-mail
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
  if p_section = 'envoyer' then
    raise exception 'L''envoi du dossier revient à l''exposant ; l''équipe valide depuis la fiche.' using errcode = '42501';
  end if;
  return prive.dossier_enregistrer(p_exposant_id, p_section, p_donnees, true);
end;
$$;
revoke execute on function public.admin_enregistrer(uuid, text, jsonb) from public, anon;
grant execute on function public.admin_enregistrer(uuid, text, jsonb) to authenticated;

-- Lecture de la fiche par l'équipe : aussi avec un accès limité à cet exposant
create or replace function public.admin_espace_lire(p_exposant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.est_admin() or droits.peut('exposants', 'lecture', p_exposant_id::text)) then
    raise exception 'Action réservée à l''équipe FLORE.' using errcode = '42501';
  end if;
  return prive.fiche_json(p_exposant_id);
end;
$$;
