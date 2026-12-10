-- FLORE 2027 · Espace exposant · 6 · Tableau de bord de contrôle
-- Structures (simples contacts et exposants), type de contact, accès ouvert ou fermé, étape « prospect »,
-- relances, capacités des espaces, catégorie d'offre (CONSIGNES.md, section 17),
-- et table des contenus (section 18).

-- ===========================================================================
-- 1. Une structure peut être un simple contact : accès fermé, sans adresse de connexion
-- ===========================================================================
alter table public.exposants add column acces_ouvert boolean;
update public.exposants set acces_ouvert = true;     -- les fiches existantes avaient déjà un accès
alter table public.exposants alter column acces_ouvert set not null;
alter table public.exposants alter column acces_ouvert set default false;
-- Décision de Morgan (10/12/2026) : accès fermé par défaut, ouvert fiche par fiche (acces_ouvert = true).

alter table public.exposants drop constraint exposants_emails_acces_check;
alter table public.exposants alter column emails_acces set default '{}';
alter table public.exposants add constraint exposants_emails_acces_check check (cardinality(emails_acces) <= 3);
alter table public.exposants add constraint exposants_acces_avec_adresse check (not acces_ouvert or cardinality(emails_acces) >= 1);

-- Étape « prospect » avant « appelé »
alter table public.exposants drop constraint exposants_etape_check;
alter table public.exposants add constraint exposants_etape_check
  check (etape in ('prospect', 'appele', 'devis_envoye', 'signe', 'paye', 'fiche_recue', 'conforme', 'refuse', 'desiste'));
alter table public.exposants alter column etape set default 'prospect';

-- Type de contact : la table accueille toutes les structures (exposants, partenaires comme Schär,
-- associations comme l'AFDIAG, intervenants, presse, prestataires)
alter table public.exposants add column type_contact text not null default 'exposant'
  check (type_contact in ('exposant', 'partenaire', 'association', 'intervenant', 'presse', 'prestataire', 'autre'));
create index exposants_type_contact_idx on public.exposants (type_contact);

-- Catégorie d'offre (onglet Offre) et activité (une phrase)
alter table public.exposants add column categorie_offre text check (char_length(categorie_offre) <= 120);
alter table public.exposants add column activite text check (char_length(activite) <= 300);

create or replace function public.exposants_normaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text[];
begin
  select coalesce(array_agg(distinct lower(btrim(e))) filter (where btrim(e) <> ''), '{}')
    into v
    from unnest(coalesce(new.emails_acces, '{}')) as e;

  if cardinality(v) > 3 then
    raise exception 'Un exposant peut avoir 3 adresses d''accès au maximum.';
  end if;
  if new.acces_ouvert is null then
    new.acces_ouvert := false;
  end if;
  if new.acces_ouvert and cardinality(v) < 1 then
    raise exception 'Pour ouvrir l''accès, indiquez au moins une adresse de connexion.';
  end if;

  if exists (select 1 from public.exposants x where x.id <> new.id and x.emails_acces && v) then
    raise exception 'Une de ces adresses d''accès est déjà utilisée par un autre exposant.';
  end if;

  new.emails_acces  := v;
  new.email         := nullif(lower(btrim(new.email)), '');
  new.membre_comite := nullif(lower(btrim(new.membre_comite)), '');
  return new;
end;
$$;

-- Accès fermé : plus de fiche, plus de fichiers, plus de création de compte
create or replace function public.mon_exposant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
    from public.exposants e
   where e.acces_ouvert
     and public.email_connecte() is not null
     and public.email_connecte() = any (e.emails_acces)
   limit 1
$$;

create or replace function public.hook_avant_creation_compte(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event #>> '{user,email}', event ->> 'email', '')));
begin
  if v_email <> ''
     and (exists (select 1 from public.admins a where a.email = v_email)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cette adresse n''est pas reconnue. Écrivez-nous à contact@flore-festival.fr.'
    )
  );
end;
$$;

-- ===========================================================================
-- 2. Relances (date, motif, auteur) : historique et règle des 10 jours sans nouvelles
-- ===========================================================================
create table public.relances (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  motif        text not null default 'autre'
               check (motif in ('sans_nouvelles', 'pieces_manquantes', 'ticket_non_paye', 'invitation', 'autre')),
  objet        text check (char_length(objet) <= 300),
  groupee      boolean not null default false,
  par          text,  -- e-mail de l'admin, ou 'claude' (rempli automatiquement)
  le           timestamptz not null default now()
);
create index relances_exposant_idx on public.relances (exposant_id, le desc);

create or replace function public.relances_auteur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.par := coalesce(public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger relances_auteur before insert on public.relances for each row execute function public.relances_auteur();
create trigger relances_journal after insert or update or delete on public.relances for each row execute function public.journaliser();

alter table public.relances enable row level security;
create policy relances_lecture_admin on public.relances for select to authenticated using (public.est_admin());
create policy relances_ajout_admin   on public.relances for insert to authenticated with check (public.est_admin());
create policy relances_suppr_admin   on public.relances for delete to authenticated using (public.est_admin_complet());
grant select, insert, delete on public.relances to authenticated;

-- ===========================================================================
-- 3. Capacité de chaque espace (vide : à définir)
-- ===========================================================================
alter table public.parametres
  add column capacite_jardin    integer check (capacite_jardin >= 0),
  add column capacite_boutique  integer check (capacite_boutique >= 0),
  add column capacite_foodtruck integer check (capacite_foodtruck >= 0),
  add column capacite_cocon     integer check (capacite_cocon >= 0);

-- ===========================================================================
-- 4. Vue de suivi : nouvelles colonnes (ajoutées à la fin, les anciennes ne bougent pas)
-- ===========================================================================
create or replace view public.vue_suivi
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
  e.id,
  e.acces_ouvert,
  e.email,
  e.telephone,
  e.categorie_offre,
  (select max(r.le) from public.relances r where r.exposant_id = e.id)                  as derniere_relance,
  (select count(*) from public.relances r where r.exposant_id = e.id)                   as nb_relances,
  e.type_contact
from public.exposants e;

-- ===========================================================================
-- 5. Performance (diagnostic Supabase) : un index manquant, une seule politique de lecture par table
-- ===========================================================================
create index exposant_options_option_idx on public.exposant_options (option_code);

drop policy admins_gestion_admin on public.admins;
create policy admins_ajout_admin on public.admins for insert to authenticated with check (public.est_admin_complet());
create policy admins_modif_admin on public.admins for update to authenticated using (public.est_admin_complet()) with check (public.est_admin_complet());
create policy admins_suppr_admin on public.admins for delete to authenticated using (public.est_admin_complet());

drop policy catalogue_gestion_admin on public.options_catalogue;
create policy catalogue_ajout_admin on public.options_catalogue for insert to authenticated with check (public.est_admin_complet());
create policy catalogue_modif_admin on public.options_catalogue for update to authenticated using (public.est_admin_complet()) with check (public.est_admin_complet());
create policy catalogue_suppr_admin on public.options_catalogue for delete to authenticated using (public.est_admin_complet());

drop policy options_gestion_admin on public.exposant_options;
create policy options_ajout_admin on public.exposant_options for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy options_modif_admin on public.exposant_options for update to authenticated using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));
create policy options_suppr_admin on public.exposant_options for delete to authenticated using (public.peut_modifier_exposant(exposant_id));

drop policy produits_gestion_admin on public.produits;
create policy produits_ajout_admin on public.produits for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy produits_modif_admin on public.produits for update to authenticated using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));
create policy produits_suppr_admin on public.produits for delete to authenticated using (public.peut_modifier_exposant(exposant_id));

drop policy documents_gestion_admin on public.documents;
create policy documents_ajout_admin on public.documents for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy documents_modif_admin on public.documents for update to authenticated using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));
create policy documents_suppr_admin on public.documents for delete to authenticated using (public.peut_modifier_exposant(exposant_id));

-- Fonctions internes : jamais appelables directement
revoke execute on function public.relances_auteur() from public, anon, authenticated;

-- ===========================================================================
-- 6. Contenus : les textes de FLORE, modifiables sans toucher au code (CONSIGNES.md, section 18)
-- Références v1 (jamais montrées aux exposants), brouillons et textes publiés.
-- ===========================================================================
create table public.contenus (
  id                uuid primary key default gen_random_uuid(),
  cle               text not null unique check (cle ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(cle) <= 80),
  titre             text not null check (char_length(btrim(titre)) between 1 and 200),
  texte             text not null default '' check (char_length(texte) <= 200000), -- markdown
  statut            text not null default 'brouillon' check (statut in ('reference', 'brouillon', 'publie')),
  version           integer not null default 1 check (version >= 1),
  visible_exposant  boolean not null default false,
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now()
);

-- Chaque changement de texte augmente la version
create or replace function public.contenus_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.texte is distinct from old.texte or new.titre is distinct from old.titre then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;
create trigger contenus_version before update on public.contenus for each row execute function public.contenus_version();
create trigger contenus_maj_le  before update on public.contenus for each row execute function public.maj_le_auto();
create trigger contenus_journal after insert or update or delete on public.contenus for each row execute function public.journaliser();

alter table public.contenus enable row level security;
create policy contenus_lecture_admin on public.contenus for select to authenticated using (public.est_admin());
create policy contenus_ajout_admin   on public.contenus for insert to authenticated with check (public.est_admin());
create policy contenus_modif_admin   on public.contenus for update to authenticated using (public.est_admin()) with check (public.est_admin());
create policy contenus_suppr_admin   on public.contenus for delete to authenticated using (public.est_admin());
grant select, insert, update, delete on public.contenus to authenticated;
revoke execute on function public.contenus_version() from public, anon, authenticated;

-- espace_lire() renvoie aussi les contenus publiés et visibles par les exposants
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
        from public.demandes m where m.exposant_id = v_id),
    'contenus', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', t.cle, 'titre', t.titre, 'texte', t.texte, 'version', t.version, 'maj_le', t.maj_le)
             order by t.titre), '[]'::jsonb)
        from public.contenus t where t.statut = 'publie' and t.visible_exposant)
  );
end;
$$;
