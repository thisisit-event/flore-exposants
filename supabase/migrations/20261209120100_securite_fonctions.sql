-- FLORE 2027 · Espace exposant · 2/5 · Sécurité (RLS), conformité, journal et fonctions espace_*
-- Règle : les exposants n'écrivent jamais directement dans les tables. Tout passe par
-- espace_lire(), espace_enregistrer() et espace_demande() (SECURITY DEFINER).

-- ===========================================================================
-- Fonctions utilitaires (identité du compte connecté)
-- ===========================================================================

-- E-mail du compte connecté, en minuscules (null hors connexion : SQL direct, Claude)
create or replace function public.email_connecte()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), '')
$$;

create or replace function public.est_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.email = public.email_connecte())
$$;

create or replace function public.est_admin_complet()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.email = public.email_connecte() and a.role = 'admin')
$$;

-- Admin : tous les exposants. Comité : seulement ceux qui lui sont attribués.
create or replace function public.peut_modifier_exposant(p_exposant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_admin_complet()
      or exists (
        select 1
          from public.exposants e
          join public.admins a on a.email = public.email_connecte() and a.role = 'comite'
         where e.id = p_exposant_id
           and e.membre_comite = a.email
      )
$$;

-- Exposant du compte connecté (null si l'adresse n'est rattachée à aucun exposant)
create or replace function public.mon_exposant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
    from public.exposants e
   where public.email_connecte() is not null
     and public.email_connecte() = any (e.emails_acces)
   limit 1
$$;

create or replace function public.fiche_verrouillee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select now() > p.date_verrouillage from public.parametres p where p.id), false)
$$;

-- Un fichier dont le document a été validé par FLORE ne peut plus être supprimé par l'exposant
create or replace function public.document_valide(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.documents d where d.chemin = p_chemin and d.etat = 'valide')
$$;

-- Nettoie un texte saisi : espaces retirés, vide devenu null, longueur contrôlée
create or replace function public.texte_propre(p_texte text, p_max integer default 5000)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(p_texte), '');
begin
  if v is not null and char_length(v) > p_max then
    raise exception 'Un texte dépasse la longueur autorisée (% caractères maximum).', p_max;
  end if;
  return v;
end;
$$;

-- ===========================================================================
-- Conformité : couleur calculée (CONSIGNES.md, section 8)
-- ===========================================================================
create or replace function public.couleur_calculee(p_exposant_id uuid, p_espace text, p_atelier_partage boolean)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.produits x where x.exposant_id = p_exposant_id) then null
    when p_espace in ('jardin', 'foodtruck') then 'rouge'
    when coalesce(p_atelier_partage, false)
      or exists (select 1 from public.produits x
                  where x.exposant_id = p_exposant_id and (x.source = 'fait_maison' or x.frais)) then 'orange'
    else 'vert'
  end
$$;

create or replace function public.exposants_couleur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.couleur_forcee then
    new.couleur_conformite := public.couleur_calculee(new.id, new.espace, new.atelier_partage);
  end if;
  return new;
end;
$$;

create or replace function public.produits_couleur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.exposant_id else new.exposant_id end;
  v_couleur text;
begin
  select public.couleur_calculee(e.id, e.espace, e.atelier_partage) into v_couleur
    from public.exposants e where e.id = v_id;
  update public.exposants e
     set couleur_conformite = v_couleur
   where e.id = v_id
     and not e.couleur_forcee
     and e.couleur_conformite is distinct from v_couleur;
  return null;
end;
$$;

create trigger exposants_couleur before insert or update on public.exposants
  for each row execute function public.exposants_couleur();
create trigger produits_couleur after insert or update or delete on public.produits
  for each row execute function public.produits_couleur();

-- ===========================================================================
-- Journal : les modifications faites par un admin ou par Claude (SQL direct)
-- Les fonctions espace_* écrivent elles-mêmes une ligne par enregistrement de l'exposant.
-- ===========================================================================
create or replace function public.journaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_id      uuid;
  v_details jsonb;
begin
  if v_qui = 'exposant' then
    return null;
  end if;

  if tg_table_name = 'exposants' then
    v_id := (v_ligne ->> 'id')::uuid;
  else
    v_id := (v_ligne ->> 'exposant_id')::uuid;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur) into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'derniere_connexion')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then
      return null;
    end if;
    if tg_table_name <> 'exposants' then
      v_details := v_details || jsonb_build_object('id', v_ligne -> 'id', 'option_code', v_ligne -> 'option_code');
    end if;
  elsif tg_op = 'INSERT' then
    v_details := v_ligne;
  else
    v_details := jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'slug', v_ligne -> 'slug',
                                                      'option_code', v_ligne -> 'option_code', 'nom', v_ligne -> 'nom'));
  end if;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, v_qui,
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

create trigger exposants_journal        after insert or update or delete on public.exposants        for each row execute function public.journaliser();
create trigger produits_journal         after insert or update or delete on public.produits         for each row execute function public.journaliser();
create trigger exposant_options_journal after insert or update or delete on public.exposant_options for each row execute function public.journaliser();
create trigger documents_journal        after insert or update or delete on public.documents        for each row execute function public.journaliser();
create trigger demandes_journal         after insert or update or delete on public.demandes         for each row execute function public.journaliser();
create trigger parametres_journal       after update on public.parametres                           for each row execute function public.journaliser();

-- ===========================================================================
-- RLS : activé partout. anon n'a accès à rien. Les exposants n'ont aucune politique :
-- ils passent uniquement par les fonctions espace_*.
-- ===========================================================================
alter table public.parametres        enable row level security;
alter table public.admins            enable row level security;
alter table public.exposants         enable row level security;
alter table public.options_catalogue enable row level security;
alter table public.exposant_options  enable row level security;
alter table public.produits          enable row level security;
alter table public.documents         enable row level security;
alter table public.demandes          enable row level security;
alter table public.journal           enable row level security;

revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- parametres
create policy parametres_lecture_admin on public.parametres for select to authenticated using (public.est_admin());
create policy parametres_modif_admin   on public.parametres for update to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());

-- admins
create policy admins_lecture_admin on public.admins for select to authenticated using (public.est_admin());
create policy admins_gestion_admin on public.admins for all to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());

-- options_catalogue
create policy catalogue_lecture_admin on public.options_catalogue for select to authenticated using (public.est_admin());
create policy catalogue_gestion_admin on public.options_catalogue for all to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());

-- exposants
create policy exposants_lecture_admin  on public.exposants for select to authenticated using (public.est_admin());
create policy exposants_creation_admin on public.exposants for insert to authenticated with check (public.est_admin_complet());
create policy exposants_modif_admin    on public.exposants for update to authenticated
  using (public.peut_modifier_exposant(id)) with check (public.peut_modifier_exposant(id));
create policy exposants_suppr_admin    on public.exposants for delete to authenticated using (public.est_admin_complet());

-- exposant_options, produits, documents
create policy options_lecture_admin on public.exposant_options for select to authenticated using (public.est_admin());
create policy options_gestion_admin on public.exposant_options for all to authenticated
  using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));

create policy produits_lecture_admin on public.produits for select to authenticated using (public.est_admin());
create policy produits_gestion_admin on public.produits for all to authenticated
  using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));

create policy documents_lecture_admin on public.documents for select to authenticated using (public.est_admin());
create policy documents_gestion_admin on public.documents for all to authenticated
  using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));

-- demandes : tout le comité peut répondre
create policy demandes_lecture_admin on public.demandes for select to authenticated using (public.est_admin());
create policy demandes_reponse_admin on public.demandes for update to authenticated
  using (public.est_admin()) with check (public.est_admin());
create policy demandes_suppr_admin   on public.demandes for delete to authenticated using (public.est_admin_complet());

-- journal : lecture seule pour les admins (écrit par les triggers et les fonctions)
create policy journal_lecture_admin on public.journal for select to authenticated using (public.est_admin());

-- ===========================================================================
-- Droits explicites (le projet n'expose pas automatiquement les nouvelles tables)
-- anon : rien. authenticated : les droits nécessaires à l'administration, filtrés par RLS.
-- Un exposant connecté n'a aucune politique RLS : ces droits ne lui donnent accès à aucune ligne.
-- ===========================================================================
grant usage on schema public to authenticated;
grant select on public.parametres, public.admins, public.exposants, public.options_catalogue,
                public.exposant_options, public.produits, public.documents, public.demandes, public.journal
  to authenticated;
grant insert, update, delete on public.admins, public.exposants, public.options_catalogue,
                                public.exposant_options, public.produits, public.documents
  to authenticated;
grant update on public.parametres to authenticated;
grant update, delete on public.demandes to authenticated;

-- ===========================================================================
-- espace_lire() : toute la fiche de l'exposant connecté, en JSON
-- ===========================================================================
create or replace function public.espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  e    public.exposants;
  p    public.parametres;
begin
  if v_id is null then
    return null;
  end if;

  select * into e from public.exposants where id = v_id;
  select * into p from public.parametres where id;

  if e.derniere_connexion is null or e.derniere_connexion < now() - interval '10 minutes' then
    perform set_config('flore.qui', 'exposant', true);
    update public.exposants set derniere_connexion = now() where id = v_id;
  end if;

  return jsonb_build_object(
    'exposant',
      to_jsonb(e) - 'etape' - 'couleur_conformite' - 'couleur_forcee' - 'membre_comite' - 'note_interne' - 'message_flore_par',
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
      'annonce_le', p.annonce_le),
    'catalogue', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', c.code, 'libelle', c.libelle, 'categorie', c.categorie,
               'prix_ht', c.prix_ht, 'unite', c.unite, 'quantite_max', c.quantite_max)
             order by c.ordre, c.code), '[]'::jsonb)
        from public.options_catalogue c
       where c.actif and c.prix_ht is not null),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', o.option_code, 'libelle', c.libelle, 'categorie', c.categorie, 'unite', c.unite,
               'quantite', o.quantite, 'prix_ht', coalesce(o.prix_ht_fige, c.prix_ht))
             order by c.ordre, c.code), '[]'::jsonb)
        from public.exposant_options o
        join public.options_catalogue c on c.code = o.option_code
       where o.exposant_id = v_id),
    'produits', (
      select coalesce(jsonb_agg(to_jsonb(x) - 'exposant_id' order by x.ordre, x.cree_le), '[]'::jsonb)
        from public.produits x where x.exposant_id = v_id),
    'documents', (
      select coalesce(jsonb_agg(to_jsonb(d) - 'exposant_id' order by d.cree_le), '[]'::jsonb)
        from public.documents d where d.exposant_id = v_id),
    'demandes', (
      select coalesce(jsonb_agg(to_jsonb(m) - 'exposant_id' - 'repondu_par' order by m.cree_le desc), '[]'::jsonb)
        from public.demandes m where m.exposant_id = v_id)
  );
end;
$$;

-- ===========================================================================
-- espace_enregistrer(section, données) : met à jour une section de la fiche
-- Sections : identite, communication, options, produits, logistique,
--            document_ajouter, document_supprimer
-- ===========================================================================
create or replace function public.espace_enregistrer(p_section text, p_donnees jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := public.mon_exposant_id();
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
  if public.fiche_verrouillee() then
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

  perform set_config('flore.qui', 'exposant', true);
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
      facebook    = case when d ? 'facebook'    then public.texte_propre(d ->> 'facebook', 300)    else facebook end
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
      select * into v_cat from public.options_catalogue c where c.code = v_code and c.actif and c.prix_ht is not null;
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
          insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, vegan, source, allergenes, frais, ordre)
          values (v_id,
                  public.texte_propre(v_item ->> 'nom', 120),
                  coalesce((v_item ->> 'sans_gluten')::boolean, false),
                  coalesce((v_item ->> 'sans_lactose')::boolean, false),
                  coalesce((v_item ->> 'vegan')::boolean, false),
                  v_item ->> 'source',
                  coalesce(array(select distinct jsonb_array_elements_text(coalesce(v_item -> 'allergenes', '[]'::jsonb))), '{}'),
                  coalesce((v_item ->> 'frais')::boolean, false),
                  v_ordre);
        else
          update public.produits set
            nom          = public.texte_propre(v_item ->> 'nom', 120),
            sans_gluten  = coalesce((v_item ->> 'sans_gluten')::boolean, false),
            sans_lactose = coalesce((v_item ->> 'sans_lactose')::boolean, false),
            vegan        = coalesce((v_item ->> 'vegan')::boolean, false),
            source       = v_item ->> 'source',
            allergenes   = coalesce(array(select distinct jsonb_array_elements_text(coalesce(v_item -> 'allergenes', '[]'::jsonb))), '{}'),
            frais        = coalesce((v_item ->> 'frais')::boolean, false),
            ordre        = v_ordre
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

  else
    raise exception 'Section inconnue.';
  end case;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'enregistrement', p_section, d);

  return jsonb_build_object('fiche', public.espace_lire()) || coalesce(v_retour, '{}'::jsonb);
end;
$$;

-- ===========================================================================
-- espace_demande(texte) : toujours autorisé, même après le verrouillage
-- ===========================================================================
create or replace function public.espace_demande(p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := public.mon_exposant_id();
  v_texte text := public.texte_propre(p_texte, 5000);
begin
  if v_id is null then
    raise exception 'Cette adresse n''est pas reconnue. Écrivez-nous à contact@flore-festival.fr.' using errcode = '42501';
  end if;
  if v_texte is null then
    raise exception 'Votre demande est vide.';
  end if;
  if (select count(*) from public.demandes m where m.exposant_id = v_id and m.cree_le > now() - interval '1 hour') >= 10 then
    raise exception 'Vous avez envoyé beaucoup de demandes en peu de temps. Réessayez dans une heure.';
  end if;

  perform set_config('flore.qui', 'exposant', true);
  insert into public.demandes (exposant_id, texte) values (v_id, v_texte);
  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'demande', 'demandes', jsonb_build_object('texte', v_texte));

  return jsonb_build_object('fiche', public.espace_lire());
end;
$$;

-- ===========================================================================
-- figer_prix_options() : à lancer après la date de verrouillage (admin ou Claude)
-- Fige le prix de chaque option commandée, pour la facture 2 dans Pennylane.
-- ===========================================================================
create or replace function public.figer_prix_options()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nb integer;
begin
  if public.email_connecte() is not null and not public.est_admin_complet() then
    raise exception 'Action réservée à l''administration.' using errcode = '42501';
  end if;
  update public.exposant_options o
     set prix_ht_fige = c.prix_ht
    from public.options_catalogue c
   where c.code = o.option_code
     and o.prix_ht_fige is null
     and c.prix_ht is not null;
  get diagnostics v_nb = row_count;
  return v_nb;
end;
$$;

-- ===========================================================================
-- Vue de suivi (lecture admin seulement, grâce à security_invoker)
-- ===========================================================================
create view public.vue_suivi
with (security_invoker = true)
as
select
  e.slug,
  e.nom_affiche                                                                         as nom,
  e.raison_sociale,
  e.espace,
  e.etape,
  e.couleur_conformite                                                                  as couleur,
  e.facture_ticket,
  e.facture_options,
  e.membre_comite,
  (select count(*) from public.exposant_options o where o.exposant_id = e.id)           as nb_options,
  (select count(*) from public.produits x where x.exposant_id = e.id)                   as nb_produits,
  (select count(*) from public.documents d where d.exposant_id = e.id)                  as documents_recus,
  (select count(*) from public.documents d where d.exposant_id = e.id and d.etat = 'valide')    as documents_valides,
  (select count(*) from public.documents d where d.exposant_id = e.id and d.etat = 'a_refaire') as documents_a_refaire,
  (select count(*) from public.demandes m where m.exposant_id = e.id and m.statut <> 'repondue') as demandes_ouvertes,
  e.derniere_connexion,
  greatest(e.maj_le, (select max(j.le) from public.journal j where j.exposant_id = e.id)) as derniere_modification,
  e.id
from public.exposants e;

revoke all on public.vue_suivi from anon;
grant select on public.vue_suivi to authenticated;

-- ===========================================================================
-- Droits d'exécution : rien pour anon, le strict nécessaire pour authenticated
-- ===========================================================================
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

grant execute on function public.espace_lire()                     to authenticated;
grant execute on function public.espace_enregistrer(text, jsonb)   to authenticated;
grant execute on function public.espace_demande(text)              to authenticated;
grant execute on function public.figer_prix_options()              to authenticated;
-- Utilisées dans les politiques RLS et Storage
grant execute on function public.email_connecte()                  to authenticated;
grant execute on function public.est_admin()                       to authenticated;
grant execute on function public.est_admin_complet()               to authenticated;
grant execute on function public.peut_modifier_exposant(uuid)      to authenticated;
grant execute on function public.mon_exposant_id()                 to authenticated;
grant execute on function public.fiche_verrouillee()               to authenticated;
grant execute on function public.document_valide(text)             to authenticated;
