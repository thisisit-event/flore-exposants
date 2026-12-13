-- FLORE 2027 · Espace exposant · Installation complète de la base
-- Fichier généré par scripts/assembler-installation.sh à partir de supabase/migrations/. Ne pas modifier à la main.
-- Uniquement pour un projet Supabase VIDE (nouveau projet de test, par exemple). Déjà installé sur flore-exposants le 9 décembre 2026 : ne pas relancer.

-- ======================================================================
-- 20261209224024_tables.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 1/5 · Tables
-- Ce fichier ne contient aucune donnée d'exposant (CONSIGNES.md, section 5).
-- Noms en français, sans accents, en minuscules : ils servent de contrat avec Claude dans claude.ai.

-- ---------------------------------------------------------------------------
-- Mise à jour automatique de maj_le
-- (une simple connexion, qui ne change que derniere_connexion, ne compte pas comme une modification)
-- ---------------------------------------------------------------------------
create or replace function public.maj_le_auto()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'maj_le' - 'derniere_connexion') = (to_jsonb(old) - 'maj_le' - 'derniere_connexion') then
    new.maj_le := old.maj_le;
    return new;
  end if;
  new.maj_le := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- parametres : une seule ligne
-- ---------------------------------------------------------------------------
create table public.parametres (
  id                    boolean primary key default true check (id),
  date_verrouillage     timestamptz not null default (timestamp '2027-03-15 23:59:00' at time zone 'Europe/Paris'),
  prix_ticket_ht        numeric(10,2) not null default 99 check (prix_ticket_ht >= 0),
  tva                   numeric(5,4) not null default 0.20 check (tva >= 0 and tva < 1),
  panneau_inclus        boolean not null default true,
  texte_infos_pratiques text check (char_length(texte_infos_pratiques) <= 5000),
  cgv_url               text check (char_length(cgv_url) <= 500),
  annonce               text check (char_length(annonce) <= 500),   -- vide : rien n'est affiché
  annonce_le            timestamptz,                                 -- rempli automatiquement
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz not null default now()
);

insert into public.parametres (id, texte_infos_pratiques) values (
  true,
  'Samedi 17 avril 2027, de 11h à 22h, à Ainterexpo, Bourg-en-Bresse.' || chr(10) ||
  'Installation le vendredi 16 avril de 14h à 18h, ou le samedi 17 avril de 7h à 9h.' || chr(10) ||
  'Contrôle des stands le samedi entre 9h et 11h, avant l''ouverture au public.'
);

-- ---------------------------------------------------------------------------
-- admins : Morgan et le comité
-- ---------------------------------------------------------------------------
create table public.admins (
  email   text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  nom     text check (char_length(nom) <= 120),
  role    text not null default 'comite' check (role in ('admin', 'comite')),
  cree_le timestamptz not null default now(),
  maj_le  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- exposants
-- ---------------------------------------------------------------------------
create table public.exposants (
  id                        uuid primary key default gen_random_uuid(),
  slug                      text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),

  -- Accès : 1 à 3 adresses, en minuscules (normalisées par trigger)
  emails_acces              text[] not null check (cardinality(emails_acces) between 1 and 3),

  -- Identité
  nom_affiche               text check (char_length(nom_affiche) <= 120),
  raison_sociale            text check (char_length(raison_sociale) <= 200),
  statut_juridique          text check (char_length(statut_juridique) <= 100),
  siret                     text check (char_length(siret) <= 30),
  tva_intra                 text check (char_length(tva_intra) <= 30),
  responsable               text check (char_length(responsable) <= 120),
  email                     text check (char_length(email) <= 200),
  telephone                 text check (char_length(telephone) <= 30),
  adresse_facturation       text check (char_length(adresse_facturation) <= 500),
  ville                     text check (char_length(ville) <= 120),

  -- Stand
  espace                    text check (espace in ('jardin', 'boutique', 'foodtruck', 'cocon')),
  numero_emplacement        text check (char_length(numero_emplacement) <= 20),

  -- Suivi FLORE (jamais modifiable par l'exposant)
  etape                     text not null default 'appele'
                            check (etape in ('appele', 'devis_envoye', 'signe', 'paye', 'fiche_recue', 'conforme', 'refuse', 'desiste')),
  facture_ticket            text not null default 'a_faire' check (facture_ticket in ('a_faire', 'envoyee', 'payee')),
  facture_options           text not null default 'a_faire' check (facture_options in ('a_faire', 'envoyee', 'payee')),
  couleur_conformite        text check (couleur_conformite in ('vert', 'orange', 'rouge')),
  couleur_forcee            boolean not null default false, -- vrai : la couleur a été fixée à la main et n'est plus recalculée
  membre_comite             text check (char_length(membre_comite) <= 200),
  note_interne              text check (char_length(note_interne) <= 5000),
  derniere_connexion        timestamptz,

  -- Message personnel de FLORE (affiché en haut de l'accueil de l'exposant, jamais modifiable par lui)
  message_flore             text check (char_length(message_flore) <= 1000), -- vide : rien n'est affiché
  message_flore_le          timestamptz,                                     -- rempli automatiquement
  message_flore_par         text check (char_length(message_flore_par) <= 200), -- e-mail de l'admin ou 'claude'

  -- Communication
  texte_court               text check (char_length(texte_court) <= 300),
  texte_long                text check (char_length(texte_long) <= 800),
  instagram                 text check (char_length(instagram) <= 200),
  site                      text check (char_length(site) <= 300),
  facebook                  text check (char_length(facebook) <= 300),

  -- Logistique
  equipe                    jsonb not null default '[]'::jsonb check (jsonb_typeof(equipe) = 'array'),
  vehicules                 jsonb not null default '[]'::jsonb check (jsonb_typeof(vehicules) = 'array'),
  materiel_apporte          text check (char_length(materiel_apporte) <= 2000),
  arrivee                   text check (arrivee in ('vendredi_14_18', 'samedi_7_9')),
  heure_arrivee_precise     text check (char_length(heure_arrivee_precise) <= 100),
  tel_jour_j                text check (char_length(tel_jour_j) <= 30),

  -- Produits (niveau stand)
  atelier_partage           boolean, -- null : pas encore répondu
  analyse_ou_certification  boolean not null default false,

  -- Engagements
  declaration_honneur       boolean not null default false,
  declaration_le            timestamptz,
  cgv_acceptees             boolean not null default false,

  cree_le                   timestamptz not null default now(),
  maj_le                    timestamptz not null default now()
);

create index exposants_emails_acces_gin on public.exposants using gin (emails_acces);

-- Adresses en minuscules, 1 à 3, et une adresse ne peut appartenir qu'à un seul exposant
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
    from unnest(new.emails_acces) as e;

  if cardinality(v) < 1 or cardinality(v) > 3 then
    raise exception 'Un exposant doit avoir de 1 à 3 adresses d''accès.';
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

-- ---------------------------------------------------------------------------
-- options_catalogue
-- ---------------------------------------------------------------------------
create table public.options_catalogue (
  code          text primary key check (code ~ '^[a-z0-9_]+$'),
  libelle       text not null check (char_length(libelle) <= 200),
  categorie     text not null check (categorie in ('electricite', 'eau', 'froid', 'separation', 'mobilier')),
  prix_ht       numeric(10,2) check (prix_ht >= 0), -- null : prix pas encore fixé, option masquée pour l'exposant
  cout_ht       numeric(10,2) check (cout_ht >= 0), -- interne, jamais montré à l'exposant
  unite         text not null check (unite in ('forfait', 'jour', 'piece')),
  quantite_max  integer not null default 1 check (quantite_max between 1 and 50),
  actif         boolean not null default true,
  ordre         integer not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- exposant_options
-- ---------------------------------------------------------------------------
create table public.exposant_options (
  exposant_id   uuid not null references public.exposants (id) on delete cascade,
  option_code   text not null references public.options_catalogue (code) on update cascade,
  quantite      integer not null default 1 check (quantite >= 1),
  prix_ht_fige  numeric(10,2) check (prix_ht_fige >= 0), -- rempli au verrouillage (fonction figer_prix_options)
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  primary key (exposant_id, option_code)
);

-- ---------------------------------------------------------------------------
-- produits
-- ---------------------------------------------------------------------------
create table public.produits (
  id            uuid primary key default gen_random_uuid(),
  exposant_id   uuid not null references public.exposants (id) on delete cascade,
  nom           text not null check (char_length(btrim(nom)) between 1 and 120),
  sans_gluten   boolean not null default false,
  sans_lactose  boolean not null default false,
  vegan         boolean not null default false,
  source        text check (source in ('certifie_afdiag', 'emballe_mention', 'fait_maison')),
  allergenes    text[] not null default '{}'
                check (allergenes <@ array['gluten', 'crustaces', 'oeufs', 'poissons', 'arachides', 'soja', 'lait',
                                           'fruits_a_coque', 'celeri', 'moutarde', 'sesame', 'sulfites', 'lupin', 'mollusques']),
  frais         boolean not null default false,
  ordre         integer not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now()
);
create index produits_exposant_idx on public.produits (exposant_id);

-- ---------------------------------------------------------------------------
-- documents (fichiers dans le bucket privé « exposants »)
-- ---------------------------------------------------------------------------
create table public.documents (
  id                uuid primary key default gen_random_uuid(),
  exposant_id       uuid not null references public.exposants (id) on delete cascade,
  type              text not null check (type in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre')),
  chemin            text not null unique check (char_length(chemin) <= 500),
  nom_original      text check (char_length(nom_original) <= 300),
  taille            bigint check (taille >= 0),
  format            text check (char_length(format) <= 100),
  etat              text not null default 'recu' check (etat in ('recu', 'valide', 'a_refaire')),
  commentaire_flore text check (char_length(commentaire_flore) <= 2000),
  valide_jusqu_au   date,
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now()
);
create index documents_exposant_idx on public.documents (exposant_id);

-- ---------------------------------------------------------------------------
-- demandes
-- ---------------------------------------------------------------------------
create table public.demandes (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  texte        text not null check (char_length(btrim(texte)) between 1 and 5000),
  statut       text not null default 'recue' check (statut in ('recue', 'en_cours', 'repondue')),
  reponse      text check (char_length(reponse) <= 5000),
  repondu_par  text check (char_length(repondu_par) <= 200),
  repondu_le   timestamptz,
  cree_le      timestamptz not null default now(),
  maj_le       timestamptz not null default now()
);
create index demandes_exposant_idx on public.demandes (exposant_id);

-- Une réponse saisie passe la demande en « repondue », avec la date et l'auteur
create or replace function public.demandes_reponse()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reponse is not null and btrim(new.reponse) <> '' and new.reponse is distinct from old.reponse then
    new.statut      := 'repondue';
    new.repondu_le  := now();
    new.repondu_par := coalesce(nullif(lower(btrim(auth.jwt() ->> 'email')), ''), 'claude');
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- journal : une ligne par enregistrement (exposant, admin ou Claude)
-- exposant_id sans clé étrangère, pour garder l'historique même après suppression
-- ---------------------------------------------------------------------------
create table public.journal (
  id           bigint generated always as identity primary key,
  exposant_id  uuid,
  qui          text not null,   -- 'exposant', e-mail d'un admin, ou 'claude'
  action       text not null,   -- 'enregistrement', 'demande', 'ajout', 'modification', 'suppression'
  section      text,
  details      jsonb,
  le           timestamptz not null default now()
);
create index journal_le_idx on public.journal (le desc);
create index journal_exposant_idx on public.journal (exposant_id, le desc);

-- ---------------------------------------------------------------------------
-- Annonce pour tous et message personnel : date et auteur remplis automatiquement
-- ---------------------------------------------------------------------------
create or replace function public.parametres_annonce()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.annonce := nullif(btrim(new.annonce), '');
  if new.annonce is distinct from old.annonce then
    new.annonce_le := case when new.annonce is null then null else now() end;
  end if;
  return new;
end;
$$;

create or replace function public.exposants_message()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_change boolean;
begin
  new.message_flore := nullif(btrim(new.message_flore), '');
  if tg_op = 'INSERT' then
    v_change := new.message_flore is not null;
  else
    v_change := new.message_flore is distinct from old.message_flore;
  end if;
  if v_change then
    if new.message_flore is null then
      new.message_flore_le  := null;
      new.message_flore_par := null;
    else
      new.message_flore_le  := now();
      new.message_flore_par := coalesce(nullif(lower(btrim(auth.jwt() ->> 'email')), ''), 'claude');
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers maj_le, normalisation, réponses
-- ---------------------------------------------------------------------------
create trigger parametres_maj_le        before update on public.parametres        for each row execute function public.maj_le_auto();
create trigger admins_maj_le            before update on public.admins            for each row execute function public.maj_le_auto();
create trigger exposants_maj_le         before update on public.exposants         for each row execute function public.maj_le_auto();
create trigger options_catalogue_maj_le before update on public.options_catalogue for each row execute function public.maj_le_auto();
create trigger exposant_options_maj_le  before update on public.exposant_options  for each row execute function public.maj_le_auto();
create trigger produits_maj_le          before update on public.produits          for each row execute function public.maj_le_auto();
create trigger documents_maj_le         before update on public.documents         for each row execute function public.maj_le_auto();
create trigger demandes_maj_le          before update on public.demandes          for each row execute function public.maj_le_auto();

create trigger exposants_normaliser before insert or update on public.exposants for each row execute function public.exposants_normaliser();
create trigger demandes_reponse     before update on public.demandes for each row execute function public.demandes_reponse();
create trigger parametres_annonce   before update on public.parametres for each row execute function public.parametres_annonce();
create trigger exposants_message    before insert or update on public.exposants for each row execute function public.exposants_message();

-- ======================================================================
-- 20261209224207_securite_fonctions.sql
-- ======================================================================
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

-- ======================================================================
-- 20261209224213_acces_comptes.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 3/5 · Qui peut créer un compte
-- Auth Hook « Before User Created » : seules les adresses présentes dans exposants.emails_acces
-- ou dans admins peuvent créer un compte (à la première connexion par code).
-- À activer ensuite dans Supabase : Authentication > Auth Hooks > Before User Created >
-- type « Postgres », schéma public, fonction hook_avant_creation_compte.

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
          or exists (select 1 from public.exposants e where v_email = any (e.emails_acces))) then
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

revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;

-- ======================================================================
-- 20261209224218_fichiers.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 4/5 · Fichiers (Storage)
-- Bucket privé « exposants », chemin <exposant_id>/<type>/<fichier>.
-- 10 Mo maximum par fichier, PDF, JPG, PNG, HEIC et HEIF seulement.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exposants', 'exposants', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- L'exposant lit seulement son dossier
create policy "flore_exposant_lit_son_dossier"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
  );

-- L'exposant envoie seulement dans son dossier, dans une rubrique connue, avant le verrouillage
create policy "flore_exposant_envoie_dans_son_dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre')
    and not public.fiche_verrouillee()
  );

-- L'exposant supprime seulement dans son dossier, avant le verrouillage, et jamais un document validé
create policy "flore_exposant_supprime_dans_son_dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and not public.fiche_verrouillee()
    and not public.document_valide(name)
  );

-- Les admins (et le comité) lisent tout
create policy "flore_admin_lit_tout"
  on storage.objects for select to authenticated
  using (bucket_id = 'exposants' and public.est_admin());

-- Les admins complets gèrent tout (purge RGPD après le festival, par exemple)
create policy "flore_admin_gere_tout"
  on storage.objects for all to authenticated
  using (bucket_id = 'exposants' and public.est_admin_complet())
  with check (bucket_id = 'exposants' and public.est_admin_complet());

-- ======================================================================
-- 20261209224223_catalogue_options.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 5/5 · Catalogue initial des options
-- Coûts Ainterexpo en cours de confirmation. Les prix exposant (prix_ht) restent vides tant que
-- Morgan ne les a pas fixés : l'option est alors masquée côté exposant.

insert into public.options_catalogue (code, libelle, categorie, prix_ht, cout_ht, unite, quantite_max, ordre) values
  ('elec_1kw',     'Électricité 1 kW (bloc partagé)',                              'electricite', null,  40, 'forfait', 1,  10),
  ('elec_4kw',     'Électricité 4 kW',                                             'electricite', null, 162, 'forfait', 1,  20),
  ('elec_8_15kw',  'Électricité de 8 à 15 kW',                                     'electricite', null, 223, 'forfait', 1,  30),
  ('eau_froide',   'Point d''eau froide (évier et raccordement)',                  'eau',         null, 140, 'forfait', 1,  40),
  ('eau_chaude',   'Point d''eau chaude et froide (évier, cumulus, raccordement)', 'eau',         null, 217, 'forfait', 1,  50),
  ('froid_vitrine','Vitrine ou armoire réfrigérée',                                'froid',       null, 108, 'jour',    2,  60),
  ('paravent',     'Paravent autoportant',                                         'separation',  null, null,'piece',   4,  70),
  ('table',        'Table 1,80 × 0,80 m',                                          'mobilier',    null,  10, 'piece',   4,  80),
  ('chaise',       'Chaise',                                                       'mobilier',    null,   2, 'piece',   6,  90),
  ('mange_debout', 'Mange-debout',                                                 'mobilier',    null,  37, 'piece',   4, 100),
  ('tabouret',     'Tabouret haut',                                                'mobilier',    null,  28, 'piece',   6, 110),
  ('comptoir',     'Comptoir 1 m',                                                 'mobilier',    null,  85, 'piece',   3, 120)
on conflict (code) do nothing;

-- ======================================================================
-- 20261210002725_structures_relances.sql
-- ======================================================================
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

-- ======================================================================
-- 20261210004811_vue_exposant_admin.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 7 · Vue exposant pour l'équipe
-- L'administration affiche la fiche d'un exposant exactement comme il la voit dans son espace.
-- La construction de la fiche passe dans un schéma interne « prive », jamais exposé par l'API.

create schema if not exists prive;

-- Fiche complète d'un exposant, au format de espace_lire()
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
  if not (public.est_admin() or public.mon_exposant_id() is not distinct from p_id) then
    return null;
  end if;
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select * into p from public.parametres where id;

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
        from public.contenus t where t.statut = 'publie' and t.visible_exposant)
  );
end;
$$;

-- L'exposant connecté : note sa connexion, puis renvoie sa fiche
create or replace function public.espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid := public.mon_exposant_id();
  v_conn timestamptz;
begin
  if v_id is null then
    return null;
  end if;
  select derniere_connexion into v_conn from public.exposants where id = v_id;
  if v_conn is null or v_conn < now() - interval '10 minutes' then
    perform set_config('flore.qui', 'exposant', true);
    update public.exposants set derniere_connexion = now() where id = v_id;
  end if;
  return prive.fiche_json(v_id);
end;
$$;

-- L'équipe (admin et comité) : la fiche d'un exposant, telle qu'il la voit
create or replace function public.admin_espace_lire(p_exposant_id uuid)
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
  return prive.fiche_json(p_exposant_id);
end;
$$;

grant execute on function public.admin_espace_lire(uuid) to authenticated;

-- ======================================================================
-- 20261210004835_fermer_admin_espace_lire_anon.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · 8 · admin_espace_lire : aucun droit pour anon (et public)
revoke execute on function public.admin_espace_lire(uuid) from public, anon;
grant execute on function public.admin_espace_lire(uuid) to authenticated;

-- ======================================================================
-- 20261210030603_qg_acces.sql
-- ======================================================================
-- FLORE 2027 · QG admin.flore-festival.fr · 9 · Membres et accès par rubrique
-- Consignes : CONSIGNES_SOCLE_ADMIN.md, section 3.
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès.
-- Ajouter quelqu'un n'envoie aucun e-mail : la personne se connecte elle-même avec son adresse.
--
-- Rubriques (liste fermée, reprise dans droits.mes_acces) :
--   tableau, exposants, plan, partenaires, activations, artistes, artistes_contrats,
--   technique, equipes, invitations, compta, association
-- « acces » n'est pas une rubrique : seul l'admin complet (table admins, rôle admin) y touche.
--
-- Construction sans DROP, ALTER ni DELETE (à appliquer par Claude dans claude.ai, à cause des REVOKE) :
-- - les fonctions qui lisent membres et acces vont dans le schéma interne « droits » : non exposé
--   par l'API, inaccessible à anon, utilisable par les comptes connectés (nécessaire pour les règles RLS) ;
-- - sur ce projet, toute nouvelle fonction est exécutable par PUBLIC : chaque fonction créée ici
--   est retirée à public et anon (section 6), puis donnée à authenticated si elle doit être appelée ;
-- - les règles existantes sont resserrées par des règles RESTRICTIVES ajoutées, sans toucher aux anciennes.

create schema if not exists droits;
grant usage on schema droits to authenticated;

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.membres (
  email     text primary key
            check (email = lower(btrim(email)) and char_length(email) <= 200
                   and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  nom       text check (char_length(nom) <= 120),
  fonction  text check (char_length(fonction) <= 200),   -- texte libre : « Directeur technique », etc.
  actif     boolean not null default true,              -- faux : plus aucun accès, l'historique reste
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now()
);

create table public.acces (
  id        uuid primary key default gen_random_uuid(),
  email     text not null references public.membres (email) on update cascade on delete cascade,
  rubrique  text not null
            check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                                'artistes_contrats', 'technique', 'equipes', 'invitations', 'compta', 'association')),
  cible     text check (cible is null or (cible = lower(btrim(cible)) and char_length(cible) between 1 and 120)),
            -- vide : toute la rubrique ; sinon un élément précis (ex. l'activation « schar »)
  niveau    text not null check (niveau in ('lecture', 'ecriture')),  -- l'écriture comprend la lecture
  cree_le   timestamptz not null default now(),
  constraint acces_unique unique nulls not distinct (email, rubrique, cible)
);

-- Adresses en minuscules, textes vides ramenés à null
create or replace function droits.membres_normaliser()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email    := lower(btrim(new.email));
  new.nom      := nullif(btrim(new.nom), '');
  new.fonction := nullif(btrim(new.fonction), '');
  return new;
end;
$$;

create or replace function droits.acces_normaliser()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  new.cible := nullif(lower(btrim(new.cible)), '');
  return new;
end;
$$;

create trigger membres_normaliser before insert or update on public.membres for each row execute function droits.membres_normaliser();
create trigger acces_normaliser   before insert or update on public.acces   for each row execute function droits.acces_normaliser();
create trigger membres_maj_le     before update on public.membres for each row execute function public.maj_le_auto();

-- ===========================================================================
-- 2. Journal : chaque modification de membres ou acces (qui, quoi, quand)
-- ===========================================================================
create or replace function droits.journaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_details jsonb;
begin
  if tg_op = 'INSERT' then
    v_details := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_details := to_jsonb(old);
  else
    select jsonb_object_agg(n.cle, n.valeur) into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle <> 'maj_le'
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then
      return null;
    end if;
    -- De qui et de quelle ligne il s'agit
    v_details := jsonb_strip_nulls(jsonb_build_object(
                   'email', to_jsonb(old) -> 'email',
                   'rubrique', to_jsonb(old) -> 'rubrique',
                   'cible', to_jsonb(old) -> 'cible')) || v_details;
  end if;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui,
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

create trigger membres_journal after insert or update or delete on public.membres for each row execute function droits.journaliser();
create trigger acces_journal   after insert or update or delete on public.acces   for each row execute function droits.journaliser();

-- ===========================================================================
-- 3. Qui peut quoi
-- ===========================================================================

-- peut(rubrique, niveau, cible) : admin complet, ou membre actif avec un accès à cette rubrique,
-- au niveau demandé (l'écriture comprend la lecture), sur toute la rubrique ou sur cette cible.
-- Sans cible : seul un accès à toute la rubrique compte.
create or replace function droits.peut(p_rubrique text, p_niveau text default 'lecture', p_cible text default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_niveau, 'lecture') in ('lecture', 'ecriture')
     and (public.est_admin_complet()
          or exists (
            select 1
              from public.membres m
              join public.acces a on a.email = m.email
             where m.email = public.email_connecte()
               and m.actif
               and a.rubrique = p_rubrique
               and (a.niveau = 'ecriture' or coalesce(p_niveau, 'lecture') = 'lecture')
               and (a.cible is null or a.cible = lower(btrim(p_cible)))))
$$;

-- mes_acces() : les rubriques et cibles de la personne connectée (pour construire le menu).
-- Admin complet : toutes les rubriques, en écriture.
create or replace function droits.mes_acces()
returns table (rubrique text, cible text, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rubrique, null::text, 'ecriture'::text
    from unnest(array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                      'artistes_contrats', 'technique', 'equipes', 'invitations', 'compta', 'association']) as r(rubrique)
   where public.est_admin_complet()
  union all
  select a.rubrique, a.cible, a.niveau
    from public.acces a
    join public.membres m on m.email = a.email
   where m.email = public.email_connecte()
     and m.actif
     and not public.est_admin_complet()
$$;

-- Les mêmes, appelables par l'API et dans les règles RLS des futures tables :
-- de simples relais (SECURITY INVOKER). Pour anon, l'appel échoue : il n'a pas accès au schéma droits.
create or replace function public.peut(p_rubrique text, p_niveau text default 'lecture', p_cible text default null)
returns boolean
language sql
stable
set search_path = ''
as $$
  select droits.peut(p_rubrique, p_niveau, p_cible)
$$;

create or replace function public.mes_acces()
returns table (rubrique text, cible text, niveau text)
language sql
stable
set search_path = ''
as $$
  select x.rubrique, x.cible, x.niveau from droits.mes_acces() as x
$$;

-- est_admin() : sert aux règles des exposants. Admin complet, ou membre actif avec un accès
-- à toute la rubrique exposants (lecture ou écriture).
create or replace function public.est_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_admin_complet() or droits.peut('exposants', 'lecture')
$$;

-- Modifier un exposant : admin complet, ou écriture sur les exposants (toute la rubrique ou cet exposant).
-- Remplace l'ancienne règle du comité (« ses » exposants), le comité passant en membres + acces.
create or replace function public.peut_modifier_exposant(p_exposant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_admin_complet() or droits.peut('exposants', 'ecriture', p_exposant_id::text)
$$;

-- Création de compte : aussi pour les membres actifs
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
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
-- 4. acces_definir(email, liste) : la grille de l'onglet Accès, enregistrée d'un coup.
-- La liste remplace les accès de la personne ; seules les différences sont écrites (et journalisées).
-- SECURITY INVOKER : les règles RLS s'appliquent (admin complet seulement).
-- ===========================================================================
create or replace function public.acces_definir(p_email text, p_acces jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_voulu jsonb;
  v_n     integer := 0;
  v_k     integer;
begin
  if not public.est_admin_complet() then
    raise exception 'Seul l''admin peut modifier les accès.' using errcode = '42501';
  end if;
  if p_acces is null or jsonb_typeof(p_acces) <> 'array' then
    raise exception 'Liste d''accès invalide.';
  end if;
  if jsonb_array_length(p_acces) > 200 then
    raise exception 'Liste d''accès trop longue.';
  end if;
  if not exists (select 1 from public.membres m where m.email = v_email) then
    raise exception 'Cette personne n''est pas dans la liste des membres.';
  end if;

  -- Une ligne par (rubrique, cible) ; en cas de doublon, l'écriture l'emporte
  select coalesce(jsonb_agg(jsonb_build_object('rubrique', x.rubrique, 'cible', x.cible, 'niveau', x.niveau)), '[]'::jsonb)
    into v_voulu
    from (
      select distinct on (r.rubrique, r.cible) r.rubrique, r.cible, r.niveau
        from (
          select btrim(e ->> 'rubrique')                     as rubrique,
                 nullif(lower(btrim(e ->> 'cible')), '')      as cible,
                 coalesce(nullif(btrim(e ->> 'niveau'), ''), 'lecture') as niveau
            from jsonb_array_elements(p_acces) as e
        ) r
       order by r.rubrique, r.cible, (r.niveau = 'ecriture') desc
    ) x;

  delete from public.acces a
   where a.email = v_email
     and not exists (select 1 from jsonb_to_recordset(v_voulu) as v(rubrique text, cible text, niveau text)
                      where v.rubrique = a.rubrique and v.cible is not distinct from a.cible);
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  update public.acces a
     set niveau = v.niveau
    from jsonb_to_recordset(v_voulu) as v(rubrique text, cible text, niveau text)
   where a.email = v_email
     and a.rubrique = v.rubrique
     and a.cible is not distinct from v.cible
     and a.niveau <> v.niveau;
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  insert into public.acces (email, rubrique, cible, niveau)
  select v_email, v.rubrique, v.cible, v.niveau
    from jsonb_to_recordset(v_voulu) as v(rubrique text, cible text, niveau text)
   where not exists (select 1 from public.acces a
                      where a.email = v_email and a.rubrique = v.rubrique and a.cible is not distinct from v.cible);
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  return v_n;
end;
$$;

-- ===========================================================================
-- 5. RLS : membres et acces réservés à l'admin complet.
-- Chaque personne lit ses propres accès seulement par mes_acces().
-- ===========================================================================
alter table public.membres enable row level security;
alter table public.acces   enable row level security;

create policy membres_lecture_admin on public.membres for select to authenticated using ((select public.est_admin_complet()));
create policy membres_ajout_admin   on public.membres for insert to authenticated with check ((select public.est_admin_complet()));
create policy membres_modif_admin   on public.membres for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy membres_suppr_admin   on public.membres for delete to authenticated using ((select public.est_admin_complet()));

create policy acces_lecture_admin on public.acces for select to authenticated using ((select public.est_admin_complet()));
create policy acces_ajout_admin   on public.acces for insert to authenticated with check ((select public.est_admin_complet()));
create policy acces_modif_admin   on public.acces for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy acces_suppr_admin   on public.acces for delete to authenticated using ((select public.est_admin_complet()));

-- Règles existantes resserrées par des règles RESTRICTIVES (elles s'ajoutent aux anciennes) :
-- la lecture seule ne permet plus aucune écriture.
create policy relances_ecriture_requise on public.relances as restrictive for insert to authenticated
  with check (public.peut_modifier_exposant(exposant_id));
create policy demandes_ecriture_requise on public.demandes as restrictive for update to authenticated
  using (public.peut_modifier_exposant(exposant_id)) with check (public.peut_modifier_exposant(exposant_id));
create policy contenus_ecriture_requise_ajout on public.contenus as restrictive for insert to authenticated
  with check ((select public.peut('exposants', 'ecriture')));
create policy contenus_ecriture_requise_modif on public.contenus as restrictive for update to authenticated
  using ((select public.peut('exposants', 'ecriture'))) with check ((select public.peut('exposants', 'ecriture')));
create policy contenus_ecriture_requise_suppr on public.contenus as restrictive for delete to authenticated
  using ((select public.peut('exposants', 'ecriture')));

-- Journal : les lignes sur les membres et les accès ne sont lues que par l'admin complet
create policy journal_acces_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('membres', 'acces'));

-- ===========================================================================
-- 6. Droits explicites (anon : rien ; les tables créées ici ne lui donnent aucun droit)
-- ===========================================================================
revoke execute on function
  droits.membres_normaliser(), droits.acces_normaliser(), droits.journaliser(),
  droits.peut(text, text, text), droits.mes_acces(),
  public.peut(text, text, text), public.mes_acces(), public.acces_definir(text, jsonb)
  from public, anon;

grant select, insert, update, delete on public.membres, public.acces to authenticated;
grant execute on function public.peut(text, text, text), public.mes_acces(), public.acces_definir(text, jsonb) to authenticated;
grant execute on function droits.peut(text, text, text), droits.mes_acces() to authenticated;

-- ===========================================================================
-- 7. Le comité passe dans membres + acces (exposants, lecture).
-- Au 10/12/2026 : aucun compte « comite », seul l'admin contact@flore-festival.fr.
-- Une ligne « comite » restée dans admins ne donne plus aucun droit : est_admin() ne la compte plus,
-- seuls le rôle « admin » et les membres actifs comptent. (Pas de DELETE ici : l'outil de migration
-- le refuse sans confirmation ; Claude dans claude.ai pourra vider ces lignes si un jour il y en a.)
-- ===========================================================================
insert into public.membres (email, nom, fonction)
select a.email, a.nom, 'Comité'
  from public.admins a
 where a.role = 'comite'
on conflict (email) do nothing;

insert into public.acces (email, rubrique, niveau)
select a.email, 'exposants', 'lecture'
  from public.admins a
 where a.role = 'comite'
on conflict do nothing;

-- ======================================================================
-- 20261210033002_qg_outils.sql
-- ======================================================================
-- FLORE 2027 · QG admin.flore-festival.fr · 10 · Outils de production
-- Consignes : CONSIGNES_OUTILS_QG.md, section 1.
-- Les outils (anciens artefacts) sont rangés dans la base, jamais dans le dépôt public :
--   outils       : une ligne par outil (titre, onglet, rubrique, cible, page HTML) ;
--   outils_docs  : les documents de chaque outil (ce que l'outil appelait sa base), mis à jour en direct.
-- Aucune ligne d'outil ici : ce fichier est public, les outils sont créés par l'import (hors dépôt).
--
-- Droits :
--   lire un outil   : peut(rubrique, 'lecture', cible), ou une des rubriques de « aussi »
--                     (code seulement : l'onglet Technique ouvre le code de l'outil artistes) ;
--   lire ses docs   : peut(rubrique, 'lecture', cible) de l'outil (jamais par « aussi ») ;
--   écrire ses docs : peut(rubrique, 'ecriture', cible) ; le chemin « _fichiers » (plans, images) : admin seul ;
--   aucun document ne peut contenir un IBAN (clé « iban » non vide, à n'importe quel niveau) ;
--   écrire un outil : admin complet seulement.
-- Construction comme qg_acces : fonctions dans le schéma interne « droits », retirées à public et anon.
-- À appliquer par Claude dans claude.ai (REVOKE et ALTER PUBLICATION demandent une confirmation).

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.outils (
  id        text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  titre     text not null check (char_length(btrim(titre)) between 1 and 200),
  onglet    text not null check (onglet in ('tableau', 'plan', 'partenaires', 'activations', 'artistes', 'technique',
                                            'equipes', 'invitations', 'compta', 'association')),
  rubrique  text not null check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                                              'artistes_contrats', 'technique', 'equipes', 'invitations', 'compta', 'association')),
  cible     text check (cible is null or (cible = lower(btrim(cible)) and char_length(cible) between 1 and 120)),
  aussi     text[] not null default '{}'
            check (aussi <@ array['tableau', 'plan', 'partenaires', 'activations', 'artistes', 'technique',
                                  'equipes', 'invitations', 'compta', 'association']::text[]),
  ordre     integer not null default 100,
  html      text not null default '' check (octet_length(html) <= 8000000),
  page      boolean generated always as (html <> '') stored,   -- faux : outil de données seules (pas dans le menu)
  maj_le    timestamptz not null default now(),
  maj_par   text
);

create table public.outils_docs (
  id        uuid primary key default gen_random_uuid(),   -- clé interne : le temps réel ne diffuse que celle-ci à la suppression
  outil     text not null references public.outils (id) on update cascade on delete cascade,
  chemin    text not null check (chemin ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$'),
  doc_id    text not null check (char_length(doc_id) between 1 and 300),
  donnees   jsonb not null default '{}'::jsonb check (pg_column_size(donnees) <= 6000000),
  version   integer not null default 1,
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now(),
  maj_par   text,
  constraint outils_docs_cle unique (outil, chemin, doc_id)
);

-- ===========================================================================
-- 2. Qui peut quoi (schéma interne droits)
-- ===========================================================================

-- Outils dont la personne connectée peut lire ou écrire les documents (sans « aussi »)
create or replace function droits.outils_permis(p_niveau text default 'lecture')
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.outils o
   where droits.peut(o.rubrique, coalesce(p_niveau, 'lecture'), o.cible)
$$;

-- Outils que la personne connectée peut ouvrir (code et menu) : sa rubrique, ou une rubrique de « aussi »
create or replace function droits.outils_lisibles()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.outils o
   where droits.peut(o.rubrique, 'lecture', o.cible)
      or exists (select 1 from unnest(o.aussi) as r(rubrique) where droits.peut(r.rubrique, 'lecture', null))
$$;

-- Droit sur les documents d'un outil (pour la couche de compatibilité : lecture seule ou non)
create or replace function droits.peut_outil(p_outil text, p_niveau text default 'lecture')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select droits.peut(o.rubrique, coalesce(p_niveau, 'lecture'), o.cible)
                     from public.outils o where o.id = p_outil), false)
$$;

create or replace function public.peut_outil(p_outil text, p_niveau text default 'lecture')
returns boolean
language sql
stable
set search_path = ''
as $$ select droits.peut_outil(p_outil, p_niveau) $$;

-- ===========================================================================
-- 3. Version, auteur, journal
-- ===========================================================================
create or replace function droits.outils_docs_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.outil <> old.outil or new.chemin <> old.chemin or new.doc_id <> old.doc_id or new.id <> old.id then
      raise exception 'Un document ne change pas d''adresse : supprimez-le et recréez-le.';
    end if;
    new.version := old.version + 1;
    new.cree_le := old.cree_le;
  else
    new.version := 1;
    new.cree_le := now();
  end if;
  -- Jamais d'IBAN dans la base (note de frais : le champ reste dans le navigateur)
  -- (recherche dans le texte du document : couvre tous les niveaux, listes comprises ; jsonb s'écrit toujours "clé": valeur)
  if new.donnees::text ~* '"iban": "[^"]' then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create or replace function droits.outils_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : qui, quoi, quand, sans recopier le contenu (ni la page, ni les données)
create or replace function droits.outils_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_action  text := case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end;
  v_details jsonb;
begin
  if tg_table_name = 'outils_docs' then
    if tg_op = 'DELETE' then
      v_details := jsonb_build_object('outil', old.outil, 'chemin', old.chemin, 'doc_id', old.doc_id, 'version', old.version);
    else
      v_details := jsonb_build_object('outil', new.outil, 'chemin', new.chemin, 'doc_id', new.doc_id, 'version', new.version);
    end if;
  else
    if tg_op = 'DELETE' then
      v_details := jsonb_build_object('outil', old.id, 'titre', old.titre);
    elsif tg_op = 'INSERT' then
      v_details := jsonb_build_object('outil', new.id, 'titre', new.titre);
    else
      select jsonb_build_object('outil', new.id, 'champs', coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb))
        into v_details
        from jsonb_each(to_jsonb(new)) as n(cle, valeur)
       where n.cle not in ('maj_le', 'maj_par')
         and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    end if;
  end if;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, v_action, tg_table_name, v_details);
  return null;
end;
$$;

create trigger outils_avant      before insert or update on public.outils
  for each row execute function droits.outils_avant();
create trigger outils_journal    after insert or update or delete on public.outils
  for each row execute function droits.outils_journal();
create trigger outils_docs_avant before insert or update on public.outils_docs
  for each row execute function droits.outils_docs_avant();
create trigger outils_docs_journal after insert or update or delete on public.outils_docs
  for each row execute function droits.outils_journal();

-- ===========================================================================
-- 4. RLS
-- ===========================================================================
alter table public.outils enable row level security;
alter table public.outils_docs enable row level security;

create policy outils_lecture on public.outils for select to authenticated
  using (id in (select x from droits.outils_lisibles() as x));
create policy outils_ajout_admin on public.outils for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy outils_modif_admin on public.outils for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy outils_suppr_admin on public.outils for delete to authenticated
  using ((select public.est_admin_complet()));

create policy outils_docs_lecture on public.outils_docs for select to authenticated
  using (outil in (select x from droits.outils_permis('lecture') as x));
create policy outils_docs_ajout on public.outils_docs for insert to authenticated
  with check (outil in (select x from droits.outils_permis('ecriture') as x)
              and (chemin <> '_fichiers' or (select public.est_admin_complet())));
create policy outils_docs_modif on public.outils_docs for update to authenticated
  using (outil in (select x from droits.outils_permis('ecriture') as x)
         and (chemin <> '_fichiers' or (select public.est_admin_complet())))
  with check (outil in (select x from droits.outils_permis('ecriture') as x)
              and (chemin <> '_fichiers' or (select public.est_admin_complet())));
create policy outils_docs_suppr on public.outils_docs for delete to authenticated
  using (outil in (select x from droits.outils_permis('ecriture') as x)
         and (chemin <> '_fichiers' or (select public.est_admin_complet())));

-- Journal : les lignes des outils ne sont lues que par l'admin complet
-- (sinon toute personne qui voit les exposants verrait l'historique du budget, de la compta…)
create policy journal_outils_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('outils', 'outils_docs'));

-- ===========================================================================
-- 5. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function
  droits.outils_permis(text), droits.outils_lisibles(), droits.peut_outil(text, text),
  droits.outils_docs_avant(), droits.outils_avant(), droits.outils_journal(),
  public.peut_outil(text, text)
  from public, anon;

grant select, insert, update, delete on public.outils, public.outils_docs to authenticated;
grant execute on function
  droits.outils_permis(text), droits.outils_lisibles(), droits.peut_outil(text, text), public.peut_outil(text, text)
  to authenticated;

-- ===========================================================================
-- 6. Temps réel : tous les écrans se mettent à jour en direct (les règles RLS s'appliquent)
-- ===========================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;
alter publication supabase_realtime add table public.outils_docs;

-- ======================================================================
-- 20261210033826_qg_emplacements.sql
-- ======================================================================
-- FLORE 2027 · QG · 11 · Emplacements du plan, reliés aux exposants
-- Une ligne par emplacement du plan en vigueur (ImplantCAD, indice H du 09/12/2026) : stands exposants,
-- stands partenaires, loges, bars, zones d'activation. Attribuer un emplacement à une structure met à jour
-- exposants.numero_emplacement automatiquement (et inversement quand on la retire).
-- Lecture : rubrique plan ou exposants. Écriture : plan ou exposants en écriture. Anon : rien.
-- Aucune donnée ici (dépôt public) : les emplacements sont importés par Claude dans claude.ai.

create table public.emplacements (
  id          uuid primary key default gen_random_uuid(),
  num         text not null unique check (num ~ '^[A-Z0-9][A-Z0-9-]{0,29}$'),
  hall        text not null check (hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')),
  type        text not null check (type in ('exposant', 'partenaire', 'activation', 'loge', 'bar', 'autre')),
  libelle     text check (char_length(libelle) <= 200),
  largeur     numeric(6,2),
  profondeur  numeric(6,2),
  surface     numeric(8,2),
  phase       text check (phase is null or phase ~ '^P[0-9]$'),
  eau         boolean not null default false,
  kw          numeric(6,2),
  x           numeric(8,2),
  y           numeric(8,2),
  rotation    numeric(6,2) not null default 0,
  indice      text not null default 'H',
  exposant_id uuid references public.exposants (id) on delete set null,
  statut      text not null default 'libre' check (statut in ('libre', 'option', 'attribue', 'reserve', 'retire')),
  note        text check (char_length(note) <= 2000),
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index emplacements_exposant on public.emplacements (exposant_id);

-- Statut cohérent avec l'attribution, auteur et date
create or replace function droits.emplacements_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.exposant_id is null and new.statut in ('option', 'attribue') then
    new.statut := 'libre';
  elsif new.exposant_id is not null and new.statut = 'libre' then
    new.statut := 'option';
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- exposants.numero_emplacement suit les attributions (plusieurs emplacements : séparés par une virgule)
create or replace function droits.emplacements_relier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := array[]::uuid[];
  v_id  uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.exposant_id is not null then v_ids := v_ids || old.exposant_id; end if;
  if tg_op in ('INSERT', 'UPDATE') and new.exposant_id is not null then v_ids := v_ids || new.exposant_id; end if;
  foreach v_id in array v_ids loop
    update public.exposants e
       set numero_emplacement = (select string_agg(m.num, ', ' order by m.num)
                                   from public.emplacements m
                                  where m.exposant_id = v_id and m.statut <> 'retire')
     where e.id = v_id
       and e.numero_emplacement is distinct from (select string_agg(m.num, ', ' order by m.num)
                                                    from public.emplacements m
                                                   where m.exposant_id = v_id and m.statut <> 'retire');
  end loop;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (coalesce(case when tg_op = 'DELETE' then old.exposant_id else new.exposant_id end,
                   case when tg_op = 'UPDATE' then old.exposant_id end),
          coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'emplacements',
          jsonb_strip_nulls(jsonb_build_object(
            'num', case when tg_op = 'DELETE' then old.num else new.num end,
            'statut', case when tg_op = 'DELETE' then old.statut else new.statut end,
            'avant_exposant', case when tg_op <> 'INSERT' then old.exposant_id end,
            'apres_exposant', case when tg_op <> 'DELETE' then new.exposant_id end)));
  return null;
end;
$$;

create trigger emplacements_avant before insert or update on public.emplacements
  for each row execute function droits.emplacements_avant();
create trigger emplacements_relier after insert or update or delete on public.emplacements
  for each row execute function droits.emplacements_relier();

alter table public.emplacements enable row level security;

create policy emplacements_lecture on public.emplacements for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.est_admin()));
create policy emplacements_ajout on public.emplacements for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')));
create policy emplacements_modif on public.emplacements for update to authenticated
  using ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')));
create policy emplacements_suppr on public.emplacements for delete to authenticated
  using ((select public.est_admin_complet()));

revoke execute on function droits.emplacements_avant(), droits.emplacements_relier() from public, anon;
grant select, insert, update, delete on public.emplacements to authenticated;

alter publication supabase_realtime add table public.emplacements;

-- ======================================================================
-- 20261210162929_acces_cle_secrete.sql
-- ======================================================================
-- Clé secrète (rôle service_role) : écriture directe par les scripts locaux de Morgan et de Claude.
-- Décision de Morgan du 10/12/2026 (contrôle total). La clé n'est jamais dans un dépôt : elle reste dans le Trousseau du Mac.
-- service_role passe outre la RLS par nature ; anon et authenticated ne changent pas.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'droits') then
    execute 'grant usage on schema droits to service_role';
    execute 'grant execute on all functions in schema droits to service_role';
  end if;
end $$;

-- ======================================================================
-- 20261210164057_qg_socle_commun.sql
-- ======================================================================
-- FLORE 2027 · QG · 12 · Socle commun : partenaires, documents, livrables, invités, artistes, budget
-- Décision de Morgan du 10/12/2026 : tout relier. Chaque fait n'existe qu'à un endroit ; les outils le lisent ici.
--   partenaires (+ documents versionnés, livrables)  → rubrique partenaires (cible = slug du partenaire)
--   invites                                          → rubrique invitations
--   artistes                                         → rubrique artistes ; leurs coûts → artistes_contrats
--   budget_lignes                                    → rubrique compta ; budget_reel() calcule le réel
--     à partir des emplacements payés, des partenaires signés et des coûts d'artistes confirmés.
-- Aucune donnée ici (dépôt public) : l'import se fait par script local avec la clé du Trousseau.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.partenaires (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  nom           text not null check (char_length(nom) between 1 and 160),
  palier        text check (palier in ('digital', 'officiel', 'majeur', 'media', 'caution', 'institution', 'autre')),
  formule       text check (char_length(formule) <= 200),     -- ex. « Majeur · Causeries de Flore »
  montant_ht    numeric(12,2) check (montant_ht is null or montant_ht >= 0),
  statut        text not null default 'prospect'
                check (statut in ('prospect', 'proposition', 'negociation', 'signe', 'decline', 'annule')),
  signe_le      date,
  annonce_publique boolean not null default false,              -- false : rien en public (ex. avant l'annonce)
  annonce_le    date,
  contact_nom   text check (char_length(contact_nom) <= 160),
  contact_email text check (char_length(contact_email) <= 200),
  couleur       text check (couleur is null or couleur ~ '^#[0-9A-Fa-f]{6}$'),
  regles        text check (char_length(regles) <= 4000),       -- règles du contrat à respecter
  note          text check (char_length(note) <= 8000),
  donnees       jsonb not null default '{}'::jsonb,             -- champs propres aux outils (options, santé…)
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.partenaires_docs (
  id            uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires (id) on delete cascade,
  type          text not null default 'proposition'
                check (type in ('proposition', 'contrat', 'convention', 'dossier', 'facture', 'autre')),
  titre         text not null check (char_length(titre) between 1 and 200),
  html          text not null default '' check (octet_length(html) <= 3000000),
  statut        text not null default 'brouillon' check (statut in ('brouillon', 'envoye', 'signe', 'archive')),
  version       int not null default 1,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);
create index partenaires_docs_partenaire on public.partenaires_docs (partenaire_id);

create table public.partenaires_docs_versions (
  id         bigint generated always as identity primary key,
  doc_id     uuid not null references public.partenaires_docs (id) on delete cascade,
  version    int not null,
  titre      text not null,
  html       text not null,
  statut     text not null,
  maj_le     timestamptz not null,
  maj_par    text,
  unique (doc_id, version)
);

create table public.livrables (
  id            uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires (id) on delete cascade,
  code          text check (char_length(code) <= 60),           -- identifiant d'origine (outil Livrables)
  article       text check (char_length(article) <= 60),        -- ex. « Art. 3.2 »
  libelle       text not null check (char_length(libelle) between 1 and 600),
  categorie     text check (char_length(categorie) <= 60),
  mois          text check (mois is null or mois ~ '^[0-9]{4}-[0-9]{2}$'),
  echeance      date,
  statut        text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'fait', 'sans_objet')),
  source        text not null default 'contrat' check (source in ('contrat', 'extra')),
  note          text check (char_length(note) <= 4000),
  donnees       jsonb not null default '{}'::jsonb,
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text,
  unique nulls not distinct (partenaire_id, code)
);
create index livrables_partenaire on public.livrables (partenaire_id);

create table public.invites (
  id            uuid primary key default gen_random_uuid(),
  nom           text not null check (char_length(nom) between 1 and 160),
  structure     text check (char_length(structure) <= 200),
  type          text not null default 'Invitation' check (char_length(type) <= 60),
  places        int not null default 1 check (places between 0 and 500),
  confirme      boolean not null default false,
  partenaire_id uuid references public.partenaires (id) on delete set null,
  note          text check (char_length(note) <= 2000),
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.artistes (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  nom           text not null check (char_length(nom) between 1 and 160),
  statut        text not null default 'pressenti'
                check (statut in ('pressenti', 'option', 'confirme', 'contrat_signe', 'annule')),
  annonce_publique boolean not null default false,
  annonce_le    date,
  scene         text check (char_length(scene) <= 160),
  horaires      jsonb not null default '{}'::jsonb,              -- arrivée, balance, set…
  fiche_tech    jsonb not null default '[]'::jsonb,              -- lignes [intitulé, valeur]
  donnees       jsonb not null default '{}'::jsonb,              -- le reste de la fiche d'origine
  note          text check (char_length(note) <= 8000),
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.artistes_couts (
  id          uuid primary key default gen_random_uuid(),
  artiste_id  uuid references public.artistes (id) on delete cascade,   -- vide : coût partagé (loges…)
  categorie   text not null default 'autre'
              check (categorie in ('cachet', 'hebergement', 'transport', 'repas', 'technique', 'partage', 'reserve', 'autre')),
  libelle     text not null check (char_length(libelle) between 1 and 400),
  montant_ht  numeric(12,2),                                    -- vide : à chiffrer
  compte      boolean not null default true,                    -- compté dans le budget
  note        text check (char_length(note) <= 2000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index artistes_couts_artiste on public.artistes_couts (artiste_id);

create table public.budget_lignes (
  code        text primary key check (code ~ '^[A-Z][A-Z0-9_-]{0,19}$'),   -- ex. L10, A16, S13
  bloc        text not null check (char_length(bloc) between 1 and 60),     -- Recette, Dépense FLORE…
  categorie   text check (char_length(categorie) <= 120),
  poste       text not null check (char_length(poste) between 1 and 400),
  pu_ht       numeric(12,2) not null default 0,
  tva         numeric(5,4) not null default 0.2 check (tva between 0 and 1),
  q_objectif  numeric(12,2) not null default 0,
  deja        numeric(12,2) not null default 0,
  source      text not null default 'manuel'
              check (source in ('manuel', 'emplacements', 'partenaires', 'artistes')),
  donnees     jsonb not null default '{}'::jsonb,                -- formule, adulte, tva_2026… (champs du BP)
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);

-- ===========================================================================
-- 2. Auteur, date, versions des documents, journal
-- ===========================================================================
create or replace function droits.socle_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Document modifié : l'ancienne version est gardée, le numéro augmente
create or replace function droits.partenaires_docs_versionner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.html is distinct from old.html or new.titre is distinct from old.titre or new.statut is distinct from old.statut then
    insert into public.partenaires_docs_versions (doc_id, version, titre, html, statut, maj_le, maj_par)
    values (old.id, old.version, old.titre, old.html, old.statut, old.maj_le, old.maj_par)
    on conflict (doc_id, version) do nothing;
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- Journal sans le contenu lourd (html) : qui, quoi, quelle ligne
create or replace function droits.socle_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, case when n.cle in ('html', 'donnees', 'fiche_tech', 'horaires') then '"(modifié)"'::jsonb else n.valeur end)
      into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'version')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then return null; end if;
  else
    v_details := v_ligne - 'html' - 'donnees' - 'fiche_tech' - 'horaires';
  end if;
  v_details := jsonb_strip_nulls(jsonb_build_object(
                 'id', v_ligne -> 'id', 'code', v_ligne -> 'code', 'slug', v_ligne -> 'slug',
                 'nom', v_ligne -> 'nom', 'titre', v_ligne -> 'titre')) || v_details;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['partenaires', 'partenaires_docs', 'livrables', 'invites', 'artistes', 'artistes_couts', 'budget_lignes'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;
create trigger partenaires_docs_versions before update on public.partenaires_docs
  for each row execute function droits.partenaires_docs_versionner();

-- ===========================================================================
-- 3. Qui peut quoi (RLS) : la base décide, pas l'écran
-- ===========================================================================
alter table public.partenaires               enable row level security;
alter table public.partenaires_docs          enable row level security;
alter table public.partenaires_docs_versions enable row level security;
alter table public.livrables                 enable row level security;
alter table public.invites                   enable row level security;
alter table public.artistes                  enable row level security;
alter table public.artistes_couts            enable row level security;
alter table public.budget_lignes             enable row level security;

-- Partenaires : toute la rubrique, ou ce partenaire précis (cible = slug)
create policy partenaires_lecture on public.partenaires for select to authenticated
  using ((select public.peut('partenaires', 'lecture')) or public.peut('partenaires', 'lecture', slug));
create policy partenaires_ajout on public.partenaires for insert to authenticated
  with check ((select public.peut('partenaires', 'ecriture')));
create policy partenaires_modif on public.partenaires for update to authenticated
  using ((select public.peut('partenaires', 'ecriture')) or public.peut('partenaires', 'ecriture', slug))
  with check ((select public.peut('partenaires', 'ecriture')) or public.peut('partenaires', 'ecriture', slug));
create policy partenaires_suppr on public.partenaires for delete to authenticated
  using ((select public.est_admin_complet()));

create or replace function droits.partenaire_permis(p_id uuid, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.partenaires p
                  where p.id = p_id and (droits.peut('partenaires', p_niveau) or droits.peut('partenaires', p_niveau, p.slug)));
$$;

create policy partenaires_docs_lecture on public.partenaires_docs for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture'));
create policy partenaires_docs_ajout on public.partenaires_docs for insert to authenticated
  with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy partenaires_docs_modif on public.partenaires_docs for update to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture')) with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy partenaires_docs_suppr on public.partenaires_docs for delete to authenticated
  using ((select public.est_admin_complet()));

create policy partenaires_docs_versions_lecture on public.partenaires_docs_versions for select to authenticated
  using (exists (select 1 from public.partenaires_docs d where d.id = doc_id and droits.partenaire_permis(d.partenaire_id, 'lecture')));

create policy livrables_lecture on public.livrables for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture'));
create policy livrables_ajout on public.livrables for insert to authenticated
  with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy livrables_modif on public.livrables for update to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture')) with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy livrables_suppr on public.livrables for delete to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture'));

create policy invites_lecture on public.invites for select to authenticated using ((select public.peut('invitations', 'lecture')));
create policy invites_ajout on public.invites for insert to authenticated with check ((select public.peut('invitations', 'ecriture')));
create policy invites_modif on public.invites for update to authenticated
  using ((select public.peut('invitations', 'ecriture'))) with check ((select public.peut('invitations', 'ecriture')));
create policy invites_suppr on public.invites for delete to authenticated using ((select public.peut('invitations', 'ecriture')));

create policy artistes_lecture on public.artistes for select to authenticated
  using ((select public.peut('artistes', 'lecture')) or (select public.peut('technique', 'lecture')));
create policy artistes_ajout on public.artistes for insert to authenticated with check ((select public.peut('artistes', 'ecriture')));
create policy artistes_modif on public.artistes for update to authenticated
  using ((select public.peut('artistes', 'ecriture'))) with check ((select public.peut('artistes', 'ecriture')));
create policy artistes_suppr on public.artistes for delete to authenticated using ((select public.est_admin_complet()));

-- Les montants des artistes : rubrique artistes_contrats (ou compta en lecture)
create policy artistes_couts_lecture on public.artistes_couts for select to authenticated
  using ((select public.peut('artistes_contrats', 'lecture')) or (select public.peut('compta', 'lecture')));
create policy artistes_couts_ajout on public.artistes_couts for insert to authenticated
  with check ((select public.peut('artistes_contrats', 'ecriture')));
create policy artistes_couts_modif on public.artistes_couts for update to authenticated
  using ((select public.peut('artistes_contrats', 'ecriture'))) with check ((select public.peut('artistes_contrats', 'ecriture')));
create policy artistes_couts_suppr on public.artistes_couts for delete to authenticated
  using ((select public.peut('artistes_contrats', 'ecriture')));

create policy budget_lignes_lecture on public.budget_lignes for select to authenticated using ((select public.peut('compta', 'lecture')));
create policy budget_lignes_ajout on public.budget_lignes for insert to authenticated with check ((select public.peut('compta', 'ecriture')));
create policy budget_lignes_modif on public.budget_lignes for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
create policy budget_lignes_suppr on public.budget_lignes for delete to authenticated using ((select public.peut('compta', 'ecriture')));

-- Journal : l'historique de ces rubriques n'est lu que par l'admin complet
create policy journal_socle_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in
         ('partenaires', 'partenaires_docs', 'livrables', 'invites', 'artistes', 'artistes_couts', 'budget_lignes'));

-- ===========================================================================
-- 4. Le réel, calculé à partir de la base (pour le BP et le tableau de bord)
-- ===========================================================================
create or replace function public.budget_reel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prix numeric := (select prix_ticket_ht from public.parametres limit 1);
begin
  if not (droits.peut('compta', 'lecture') or droits.peut('tableau', 'lecture')) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'calcule_le', now(),
    'stands', (
      select jsonb_build_object(
        'prix_ht', v_prix,
        'total', count(*) filter (where m.statut <> 'retire'),
        'libres', count(*) filter (where m.statut = 'libre'),
        'en_option', count(*) filter (where m.statut = 'option'),
        'attribues', count(*) filter (where m.statut in ('attribue', 'reserve')),
        'payes', count(*) filter (where m.statut in ('attribue', 'reserve') and e.facture_ticket = 'payee'),
        'montant_paye_ht', coalesce(v_prix, 0) * count(*) filter (where m.statut in ('attribue', 'reserve') and e.facture_ticket = 'payee'),
        'par_hall', (select coalesce(jsonb_object_agg(h.hall, h.n), '{}'::jsonb)
                       from (select hall, count(*) n from public.emplacements
                              where type = 'exposant' and statut <> 'retire' group by hall) h))
        from public.emplacements m left join public.exposants e on e.id = m.exposant_id
       where m.type = 'exposant'),
    'partenaires', (
      select jsonb_build_object(
        'signes', count(*) filter (where statut = 'signe'),
        'montant_signe_ht', coalesce(sum(montant_ht) filter (where statut = 'signe'), 0),
        'en_cours', count(*) filter (where statut in ('proposition', 'negociation')),
        'montant_en_cours_ht', coalesce(sum(montant_ht) filter (where statut in ('proposition', 'negociation')), 0),
        'par_palier', (select coalesce(jsonb_object_agg(x.palier, x.m), '{}'::jsonb)
                         from (select coalesce(palier, 'autre') palier, sum(montant_ht) m from public.partenaires
                                where statut = 'signe' group by 1) x))
        from public.partenaires),
    'artistes', (
      select jsonb_build_object(
        'confirmes', (select count(*) from public.artistes where statut in ('confirme', 'contrat_signe')),
        'cout_compte_ht', coalesce(sum(montant_ht) filter (where compte and categorie <> 'reserve'), 0),
        'reserve_ht', coalesce(sum(montant_ht) filter (where compte and categorie = 'reserve'), 0),
        'a_chiffrer', count(*) filter (where montant_ht is null and compte))
        from public.artistes_couts)
  );
end;
$$;

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.socle_avant(), droits.partenaires_docs_versionner(), droits.socle_journal(),
  droits.partenaire_permis(uuid, text), public.budget_reel() from public, anon;
grant execute on function droits.partenaire_permis(uuid, text), public.budget_reel() to authenticated;

grant select, insert, update, delete on public.partenaires, public.partenaires_docs, public.livrables, public.invites,
  public.artistes, public.artistes_couts, public.budget_lignes to authenticated;
grant select on public.partenaires_docs_versions to authenticated;
grant all on public.partenaires, public.partenaires_docs, public.partenaires_docs_versions, public.livrables,
  public.invites, public.artistes, public.artistes_couts, public.budget_lignes to service_role;
grant execute on function public.budget_reel() to service_role;

alter publication supabase_realtime add table public.partenaires, public.partenaires_docs, public.livrables,
  public.invites, public.artistes, public.artistes_couts, public.budget_lignes;

-- ======================================================================
-- 20261210164422_qg_lien_partenaires_budget.sql
-- ======================================================================
-- FLORE 2027 · QG · 13 · Le montant d'un partenaire alimente sa ligne du BP 2027
-- Une ligne du budget liée à un partenaire (source « partenaires », donnees.partenaire = slug) prend son montant HT.
-- Un seul endroit à modifier : la fiche du partenaire. Le BP suit tout seul.
create or replace function droits.partenaires_vers_budget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.montant_ht is distinct from old.montant_ht or new.slug is distinct from old.slug then
    update public.budget_lignes
       set pu_ht = coalesce(new.montant_ht, 0)
     where source = 'partenaires'
       and donnees ->> 'partenaire' = new.slug
       and pu_ht is distinct from coalesce(new.montant_ht, 0);
  end if;
  return null;
end;
$$;

create trigger partenaires_budget after insert or update on public.partenaires
  for each row execute function droits.partenaires_vers_budget();

revoke execute on function droits.partenaires_vers_budget() from public, anon;

-- ======================================================================
-- 20261210164515_qg_budget_precision.sql
-- ======================================================================
-- FLORE 2027 · QG · 14 · Lignes du BP : prix HT sans arrondi (le BP calcule le HT depuis le TTC : 28,1636 €)
alter table public.budget_lignes
  alter column pu_ht      type numeric,
  alter column q_objectif type numeric,
  alter column deja       type numeric;

-- ======================================================================
-- 20261210184517_espace_dossier_v2.sql
-- ======================================================================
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

-- ======================================================================
-- 20261210201018_qg_association.sql
-- ======================================================================
-- FLORE 2027 · QG · 14 · Association : identité, documents officiels, démarches administratives
-- Onglet Association de admin.flore-festival.fr (assets/association.js du dépôt flore-admin).
--   association_infos      une seule ligne : l'identité de l'association (dénomination, SIRET, RNA, siège…)
--   association_docs       les documents officiels (statuts, licence, marque, assurance…), fichier dans le bucket privé « association » ;
--                          un document lié à un partenaire (partenaire_id, ex. contrat signé) apparaît aussi dans sa fiche
--   association_demarches  le registre des démarches administratives (organisme, statut, échéance, référence)
-- Droits : rubrique « association » de l'onglet Accès. Lecture pour lire, écriture pour modifier. anon : rien.
-- Un document lié à un partenaire suit aussi les droits de ce partenaire (droits.partenaire_permis, comme partenaires_docs).
-- Jamais d'IBAN complet : un compte bancaire se résume à un libellé, une banque et 4 caractères au plus ;
-- un IBAN valide (longueur du pays et clé de contrôle justes) écrit dans n'importe quel champ est refusé.
-- Aucune donnée ici (dépôt public) : la ligne d'identité est créée vide, remplie ensuite dans la base.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.association_infos (
  id                    boolean primary key default true check (id),    -- une seule ligne
  denomination          text check (char_length(denomination) <= 200),
  forme                 text check (char_length(forme) <= 120),          -- ex. « Association loi 1901 »
  siret                 text check (siret ~ '^[0-9]{14}$'),
  rna                   text check (rna ~ '^W[0-9A-Z]{9}$'),
  siege                 text check (char_length(siege) <= 400),
  president             text check (char_length(president) <= 160),
  code_naf              text check (code_naf ~ '^[0-9]{2}\.[0-9]{2}[A-Z]$'),
  date_creation         date,
  objet_social          text check (char_length(objet_social) <= 8000),
  derniere_ag_date      date,
  derniere_ag_intitule  text check (char_length(derniere_ag_intitule) <= 300),
  comptes               jsonb not null default '[]'::jsonb
                        check (jsonb_typeof(comptes) = 'array' and jsonb_array_length(comptes) <= 10),
                        -- [{ "libelle": "Compte courant", "banque": "…", "fin": "1234" }] : jamais l'IBAN
  donnees               jsonb not null default '{}'::jsonb check (jsonb_typeof(donnees) = 'object'),
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz not null default now(),
  maj_par               text
);

create table public.association_docs (
  id          uuid primary key default gen_random_uuid(),
  categorie   text not null default 'autre'
              check (categorie in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  date_doc    date,
  statut      text not null default 'valide'
              check (statut in ('en_instruction', 'depose', 'valide', 'a_faire', 'expire', 'archive')),
  echeance    date,                                                     -- renouvellement, expiration…
  partenaire_id uuid references public.partenaires (id) on delete set null,   -- document d'un partenaire (contrat signé…)
  chemin      text unique check (chemin ~ '^((licence|marque|statuts|assurance|contrat|logo|fiscal|autre)|partenaires/[0-9a-f-]{36})/[A-Za-z0-9._-]{1,160}$'),
              -- objet dans le bucket « association » : <catégorie>/<fichier>, ou partenaires/<partenaire_id>/<fichier>
              -- quand il est déposé depuis la fiche d'un partenaire ; vide : document attendu, pas encore de fichier
  type_mime   text check (type_mime in ('application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml')),
  note        text check (char_length(note) <= 4000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check ((chemin is null) = (type_mime is null))
);
create index association_docs_categorie on public.association_docs (categorie, ordre);
create index association_docs_partenaire on public.association_docs (partenaire_id) where partenaire_id is not null;

create table public.association_demarches (
  id          uuid primary key default gen_random_uuid(),
  titre       text not null check (char_length(btrim(titre)) between 1 and 300),
  organisme   text check (char_length(organisme) <= 200),               -- préfecture, INPI, URSSAF, DRAC…
  statut      text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'fait', 'sans_objet')),
  echeance    date,
  reference   text check (char_length(reference) <= 200),               -- numéro de dossier, de récépissé…
  note        text check (char_length(note) <= 4000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index association_demarches_echeance on public.association_demarches (echeance);

-- ===========================================================================
-- 2. Jamais d'IBAN, comptes résumés, normalisation
-- ===========================================================================
-- Vrai si le texte contient un IBAN valide : pays européen courant, longueur exacte du pays, clé modulo 97 juste.
-- Longueur et clé évitent de refuser un numéro de dossier ordinaire. Écrit d'un bloc ou par groupes de 4.
create or replace function droits.contient_iban(p_texte text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_t     text := upper(p_texte);
  v_brut  text;
  v_cand  text;
  v_long  int;
  v_iban  text;
  v_num   text;
  v_c     text;
  i       int;
  p       int;
begin
  if p_texte is null or v_t !~ '[A-Z]{2}[0-9]{2}(?:[ ]?[A-Z0-9]){11}' then return false; end if;
  -- Chaque position possible (un motif plus long placé juste avant ne doit pas masquer l'IBAN)
  for p in 1 .. greatest(char_length(v_t) - 14, 0) loop
    if substr(v_t, p, 4) !~ '^[A-Z]{2}[0-9]{2}$' then continue; end if;
    v_brut := substring(substr(v_t, p, 64) from '^[A-Z]{2}[0-9]{2}(?:[ ]?[A-Z0-9]){11,30}');
    if v_brut is null then continue; end if;
    v_cand := replace(v_brut, ' ', '');
    v_long := case substr(v_cand, 1, 2)
                when 'FR' then 27 when 'MC' then 27 when 'IT' then 27 when 'DE' then 22 when 'GB' then 22
                when 'IE' then 22 when 'CH' then 21 when 'LI' then 21 when 'ES' then 24 when 'PT' then 25
                when 'BE' then 16 when 'LU' then 20 when 'AT' then 20 when 'NL' then 18 else null end;
    if v_long is null or char_length(v_cand) < v_long then continue; end if;
    -- Le motif peut déborder sur le mot suivant : on garde la longueur du pays
    v_iban := substr(v_cand, 5, v_long - 4) || substr(v_cand, 1, 4);
    v_num := '';
    for i in 1 .. char_length(v_iban) loop
      v_c := substr(v_iban, i, 1);
      v_num := v_num || case when v_c ~ '[0-9]' then v_c else (ascii(v_c) - 55)::text end;
    end loop;
    if (v_num::numeric % 97) = 1 then return true; end if;
  end loop;
  return false;
end;
$$;

create or replace function droits.association_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_compte jsonb;
begin
  if droits.contient_iban(to_jsonb(new)::text) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base : gardez seulement les 4 derniers caractères.' using errcode = '42501';
  end if;

  if tg_table_name = 'association_infos' then
    new.siret := nullif(regexp_replace(coalesce(new.siret, ''), '[^0-9]', '', 'g'), '');
    new.rna := nullif(upper(regexp_replace(coalesce(new.rna, ''), '\s', '', 'g')), '');
    new.code_naf := nullif(upper(regexp_replace(coalesce(new.code_naf, ''), '\s', '', 'g')), '');
    if new.code_naf ~ '^[0-9]{4}[A-Z]$' then new.code_naf := substr(new.code_naf, 1, 2) || '.' || substr(new.code_naf, 3); end if;
    new.denomination := nullif(btrim(new.denomination), '');
    new.forme := nullif(btrim(new.forme), '');
    new.siege := nullif(btrim(new.siege), '');
    new.president := nullif(btrim(new.president), '');
    new.objet_social := nullif(btrim(new.objet_social), '');
    new.derniere_ag_intitule := nullif(btrim(new.derniere_ag_intitule), '');
    -- Comptes : libellé, banque, 4 derniers caractères au plus. Rien d'autre.
    for v_compte in select value from jsonb_array_elements(new.comptes) loop
      if jsonb_typeof(v_compte) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_compte) k where k not in ('libelle', 'banque', 'fin'))
         or char_length(coalesce(v_compte ->> 'libelle', '')) > 120
         or char_length(coalesce(v_compte ->> 'banque', '')) > 120
         or coalesce(v_compte ->> 'fin', '') !~ '^[A-Za-z0-9]{0,4}$' then
        raise exception 'Compte bancaire : libellé, banque et 4 derniers caractères au plus.' using errcode = '22023';
      end if;
    end loop;
  else
    new.titre := btrim(new.titre);
  end if;

  -- Document déposé par quelqu'un qui n'a que les droits d'un partenaire (pas l'écriture sur l'association) :
  -- son fichier doit être rangé sous partenaires/<ce partenaire>/. Sinon, en liant à son partenaire le chemin
  -- d'un fichier de l'association (statuts…), il s'en ouvrirait la lecture. (Claude et la clé secrète : non concernés.)
  if tg_table_name = 'association_docs' and current_user = 'authenticated' then
    if new.chemin is not null
       and (tg_op = 'INSERT' or new.chemin is distinct from old.chemin or new.partenaire_id is distinct from old.partenaire_id)
       and not droits.peut('association', 'ecriture')
       and (new.partenaire_id is null or new.chemin not like 'partenaires/' || new.partenaire_id::text || '/%') then
      raise exception 'Ce fichier doit être déposé depuis la fiche de son partenaire.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal
do $$
declare t text;
begin
  foreach t in array array['association_infos', 'association_docs', 'association_demarches'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.association_controler()', t || '_a_controler', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;

-- ===========================================================================
-- 3. Qui peut quoi (RLS) : rubrique association
-- ===========================================================================
alter table public.association_infos     enable row level security;
alter table public.association_docs      enable row level security;
alter table public.association_demarches enable row level security;

create policy association_infos_lecture on public.association_infos for select to authenticated
  using ((select public.peut('association', 'lecture')));
create policy association_infos_ajout on public.association_infos for insert to authenticated
  with check ((select public.peut('association', 'ecriture')));
create policy association_infos_modif on public.association_infos for update to authenticated
  using ((select public.peut('association', 'ecriture'))) with check ((select public.peut('association', 'ecriture')));
create policy association_infos_suppr on public.association_infos for delete to authenticated
  using ((select public.est_admin_complet()));

-- Documents : toute l'association, ou le partenaire lié (même règle que partenaires_docs)
create policy association_docs_lecture on public.association_docs for select to authenticated
  using ((select public.peut('association', 'lecture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'lecture')));
create policy association_docs_ajout on public.association_docs for insert to authenticated
  with check ((select public.peut('association', 'ecriture'))
              or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));
create policy association_docs_modif on public.association_docs for update to authenticated
  using ((select public.peut('association', 'ecriture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')))
  with check ((select public.peut('association', 'ecriture'))
              or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));
create policy association_docs_suppr on public.association_docs for delete to authenticated
  using ((select public.peut('association', 'ecriture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));

create policy association_demarches_lecture on public.association_demarches for select to authenticated
  using ((select public.peut('association', 'lecture')));
create policy association_demarches_ajout on public.association_demarches for insert to authenticated
  with check ((select public.peut('association', 'ecriture')));
create policy association_demarches_modif on public.association_demarches for update to authenticated
  using ((select public.peut('association', 'ecriture'))) with check ((select public.peut('association', 'ecriture')));
create policy association_demarches_suppr on public.association_demarches for delete to authenticated
  using ((select public.peut('association', 'ecriture')));

-- Journal : l'historique de l'association n'est lu que par l'admin complet
create policy journal_association_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in
         ('association_infos', 'association_docs', 'association_demarches'));

-- ===========================================================================
-- 4. Fichiers : bucket privé « association »
--    <catégorie>/<fichier> : droits de l'association ;
--    un fichier dont le document est lié à un partenaire : aussi les droits de ce partenaire ;
--    partenaires/<partenaire_id>/<fichier> : dépôt depuis la fiche du partenaire (écriture sur ce partenaire).
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('association', 'association', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Le fichier appartient-il à un document lié à un partenaire sur lequel la personne a ce niveau ?
create or replace function droits.association_fichier_permis(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.association_docs d
                  where d.chemin = p_chemin and d.partenaire_id is not null
                    and droits.partenaire_permis(d.partenaire_id, p_niveau));
$$;

-- Dossier partenaires/<id>/ : écriture sur ce partenaire
create or replace function droits.association_dossier_partenaire(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (storage.foldername(p_chemin))[1] = 'partenaires'
     and coalesce(droits.partenaire_permis(droits.uuid_ou_null((storage.foldername(p_chemin))[2]), p_niveau), false);
$$;

create policy "flore_association_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'association'
         and ((select public.peut('association', 'lecture')) or droits.association_fichier_permis(name, 'lecture')));
create policy "flore_association_envoi"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'association'
    and (((storage.foldername(name))[1] in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre', 'partenaires')
          and (select public.peut('association', 'ecriture')))
         or droits.association_dossier_partenaire(name, 'ecriture'))
  );
create policy "flore_association_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'association' and (select public.peut('association', 'ecriture')))
  with check (
    bucket_id = 'association'
    and (storage.foldername(name))[1] in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre', 'partenaires')
    and (select public.peut('association', 'ecriture'))
  );
create policy "flore_association_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'association'
         and ((select public.peut('association', 'ecriture'))
              or droits.association_fichier_permis(name, 'ecriture')
              or droits.association_dossier_partenaire(name, 'ecriture')));

-- ===========================================================================
-- 5. La ligne d'identité, vide (remplie ensuite dans la base, jamais dans ce dépôt)
-- ===========================================================================
insert into public.association_infos (id) values (true) on conflict (id) do nothing;

-- ===========================================================================
-- 6. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.contient_iban(text), droits.association_controler(),
  droits.association_fichier_permis(text, text), droits.association_dossier_partenaire(text, text) from public, anon;
grant execute on function droits.contient_iban(text), droits.association_fichier_permis(text, text),
  droits.association_dossier_partenaire(text, text) to authenticated;

grant select, insert, update, delete on public.association_infos, public.association_docs,
  public.association_demarches to authenticated;
grant all on public.association_infos, public.association_docs, public.association_demarches to service_role;

alter publication supabase_realtime add table public.association_infos, public.association_docs, public.association_demarches;

-- ======================================================================
-- 20261210203022_cle_secrete_fonctions_droits.sql
-- ======================================================================
-- Clé secrète (service_role) : exécution des fonctions des schémas droits et prive créées après le 10/12/2026.
-- Les contrôles appelés par les tables (ex. droits.contient_iban, vérification anti-IBAN) doivent aussi
-- fonctionner pour les scripts locaux qui écrivent avec la clé secrète. anon et authenticated ne changent pas.
do $$
declare s text;
begin
  foreach s in array array['droits', 'prive'] loop
    if exists (select 1 from pg_namespace where nspname = s) then
      execute format('grant usage on schema %I to service_role', s);
      execute format('grant execute on all functions in schema %I to service_role', s);
      execute format('alter default privileges in schema %I grant execute on functions to service_role', s);
    end if;
  end loop;
end $$;

-- ======================================================================
-- 20261210213000_qg_notes_de_frais.sql
-- ======================================================================
-- FLORE 2027 · QG · 15 · Compta : notes de frais
-- Onglet Compta de admin.flore-festival.fr (assets/ndf.js du dépôt flore-admin), route #/compta/notes-de-frais.
-- Remplace l'outil importé « Note de frais MGE » (un seul brouillon) par un registre :
--   notes_de_frais            une ligne par note (NDF-AAAA-NNN) : demandeur, dépenses, trajets, totaux, étapes
--                             (brouillon, à signer, signée, validée, payée, archivée), PDF et justificatifs dans le bucket « compta »
--   notes_de_frais_reglages   une seule ligne : en-tête de l'association sur le PDF, demandeur et validateur par défaut, barème
--   prochain_numero_ndf(an)   le numéro suivant de l'année, pour les membres qui écrivent en compta
-- Droits : rubrique « compta » de l'onglet Accès. Lecture pour lire, écriture pour modifier. anon : rien.
-- RÈGLE ABSOLUE : aucune colonne IBAN. L'IBAN du demandeur reste dans son navigateur et n'apparaît que sur le PDF
-- généré sur son appareil pour la signature. Un texte qui ressemble à un IBAN français (FR + 25 caractères,
-- d'un bloc ou par groupes) est refusé dans tous les champs, listes JSON comprises (contrainte CHECK). Seule une forme
-- masquée est gardée (iban_masque : pays, clé et 4 derniers caractères), pour l'archive et l'aperçu.
-- Une note signée (ou plus loin) ne change plus de contenu ; elle peut repasser en brouillon (dates d'étape effacées),
-- sauf une note payée ou archivée : seul l'admin complet la rouvre. Une note importée (PDF déjà signé) reste modifiable.
-- Aucune donnée ici (dépôt public) : la ligne de réglages est créée vide, les notes sont importées hors dépôt.

-- ===========================================================================
-- 1. Jamais d'IBAN
-- ===========================================================================
-- Vrai si le texte contient quelque chose qui ressemble à un IBAN français : FR, 2 chiffres, puis 23 caractères
-- (chiffres ou lettres), séparés au plus par une espace, un point, un tiret ou une espace insécable.
-- Un IBAN masqué (« FR76 •••• 0000 ») passe.
create or replace function droits.ndf_iban_present(p_texte text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(upper(p_texte) ~ 'FR[0-9]{2}([ . -]?[0-9A-Z]){23}', false)
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
create table public.notes_de_frais (
  id                   uuid primary key default gen_random_uuid(),
  numero               text not null unique check (numero ~ '^NDF-[0-9]{4}-[0-9]{3,4}$'),
  etablie_le           date not null default current_date,
  demandeur_nom        text check (char_length(demandeur_nom) <= 160),
  demandeur_fonction   text check (char_length(demandeur_fonction) <= 160),
  demandeur_adresse    text check (char_length(demandeur_adresse) <= 400),
  demandeur_email      text check (char_length(demandeur_email) <= 200),
  validateur           text check (char_length(validateur) <= 200),        -- nom et fonction (ex. trésorière)
  iban_masque          text check (iban_masque ~ '^[A-Z]{2}[0-9]{2} •••• [0-9A-Z]{4}$'),
                       -- seulement le pays, la clé et les 4 derniers caractères (ex. « FR76 •••• 0000 ») : jamais l'IBAN
  periode              text check (char_length(periode) <= 200),
  explication          text check (char_length(explication) <= 8000),
  lignes               jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) <= 200),
                       -- [{ "date", "four", "motif", "projet", "cat", "ttc", "tva" }] : une ligne = un justificatif (J1, J2…)
  trajets              jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(trajets) = 'array' and jsonb_array_length(trajets) <= 200),
                       -- [{ "date", "trajet", "motif", "projet", "km" }] : indemnités kilométriques
  ik_cv                int not null default 5 check (ik_cv between 3 and 7),   -- puissance fiscale (barème)
  ik_electrique        boolean not null default false,                         -- +20 %
  tva                  boolean not null default false,                         -- TVA affichée (dépenses récupérables)
  total_ttc            numeric(12,2) not null default 0 check (total_ttc >= 0),
  part_flore           numeric(12,2) not null default 0 check (part_flore >= 0),
  part_asso            numeric(12,2) not null default 0 check (part_asso >= 0),   -- tout ce qui n'est pas FLORE
  statut               text not null default 'brouillon'
                       check (statut in ('brouillon', 'a_signer', 'signee', 'validee', 'payee', 'archivee')),
  origine              text not null default 'creee' check (origine in ('creee', 'importee')),
                       -- importee : PDF déjà signé déposé pour classer une ancienne note
  signe_le             date,
  valide_le            date,
  paye_le              date,
  reference_virement   text check (char_length(reference_virement) <= 120),
  pdf_chemin           text check (pdf_chemin ~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'),
                       -- objet du bucket « compta » : la note seule (IBAN masqué), générée ou importée
  justificatifs        jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(justificatifs) = 'array' and jsonb_array_length(justificatifs) <= 60),
                       -- [{ "code": "J1", "titre", "chemin": "ndf/<id>/…", "type_mime" }] dans l'ordre des dépenses
  pennylane_exporte_le timestamptz,
  note                 text check (char_length(note) <= 4000),                -- note interne
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),
  maj_par              text,
  constraint notes_de_frais_parts check (part_flore + part_asso = total_ttc),
  constraint notes_de_frais_sans_iban check (not droits.ndf_iban_present(concat_ws(' ',
    numero, demandeur_nom, demandeur_fonction, demandeur_adresse, demandeur_email, validateur, iban_masque, periode, explication,
    lignes::text, trajets::text, reference_virement, pdf_chemin, justificatifs::text, note)))
);
create index notes_de_frais_etablie on public.notes_de_frais (etablie_le desc);
create index notes_de_frais_statut on public.notes_de_frais (statut);

create table public.notes_de_frais_reglages (
  id                   boolean primary key default true check (id),            -- une seule ligne
  association_nom      text check (char_length(association_nom) <= 160),       -- en-tête du PDF
  association_mentions text check (char_length(association_mentions) <= 200), -- ex. « Association loi 1901 · SIREN … »
  association_adresse  text check (char_length(association_adresse) <= 400),
  association_email    text check (char_length(association_email) <= 200),
  logo_chemin          text check (logo_chemin ~ '^reglages/[A-Za-z0-9._-]{1,160}$'),   -- PNG ou JPEG du bucket « compta »
  demandeur_nom        text check (char_length(demandeur_nom) <= 160),        -- demandeur par défaut d'une nouvelle note
  demandeur_fonction   text check (char_length(demandeur_fonction) <= 160),
  demandeur_adresse    text check (char_length(demandeur_adresse) <= 400),
  demandeur_email      text check (char_length(demandeur_email) <= 200),
  validateur           text check (char_length(validateur) <= 200),
  ik_cv                int not null default 5 check (ik_cv between 3 and 7),
  ik_electrique        boolean not null default false,
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),
  maj_par              text,
  constraint notes_de_frais_reglages_sans_iban check (not droits.ndf_iban_present(concat_ws(' ',
    association_nom, association_mentions, association_adresse, association_email, logo_chemin,
    demandeur_nom, demandeur_fonction, demandeur_adresse, demandeur_email, validateur)))
);

-- ===========================================================================
-- 3. Contrôles, étapes, auteur
-- ===========================================================================
create or replace function droits.ndf_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_j     jsonb;
  v_i     int := 0;
  v_admin boolean := current_user <> 'authenticated' or public.est_admin_complet();
begin
  if tg_table_name = 'notes_de_frais' then
    new.numero := upper(btrim(new.numero));
    new.reference_virement := nullif(btrim(new.reference_virement), '');

    -- Justificatifs : J1, J2… dans l'ordre, rangés sous le dossier de la note
    for v_j in select value from jsonb_array_elements(new.justificatifs) loop
      v_i := v_i + 1;
      if jsonb_typeof(v_j) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_j) k where k not in ('code', 'titre', 'chemin', 'type_mime'))
         or coalesce(v_j ->> 'code', '') <> 'J' || v_i
         or char_length(coalesce(v_j ->> 'titre', '')) > 200
         or coalesce(v_j ->> 'chemin', '') not like 'ndf/' || new.id::text || '/%'
         or coalesce(v_j ->> 'chemin', '') !~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'
         or coalesce(v_j ->> 'type_mime', '') not in ('application/pdf', 'image/jpeg', 'image/png') then
        raise exception 'Justificatif % : code J1, J2… dans l''ordre, fichier PDF, JPEG ou PNG de cette note.', v_i using errcode = '22023';
      end if;
    end loop;
    if new.pdf_chemin is not null and new.pdf_chemin not like 'ndf/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de cette note.' using errcode = '22023';
    end if;

    if tg_op = 'UPDATE' then
      if new.id <> old.id then raise exception 'Une note ne change pas d''identifiant.'; end if;
      new.cree_le := old.cree_le;
      -- Retour en brouillon : les dates d'étape sont effacées ; une note payée ou archivée : admin complet seulement
      if new.statut = 'brouillon' and old.statut <> 'brouillon' then
        if old.statut in ('payee', 'archivee') and not v_admin then
          raise exception 'Une note payée ne repasse pas en brouillon (admin seulement).' using errcode = '42501';
        end if;
        new.signe_le := null; new.valide_le := null; new.paye_le := null;
      -- Contenu figé après la signature (note créée ici) : il faut la rouvrir en brouillon
      elsif old.statut in ('signee', 'validee', 'payee', 'archivee') and old.origine = 'creee' and not v_admin
            and (new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
                 new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
                 new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.origine)
                is distinct from
                (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
                 old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
                 old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.origine) then
        raise exception 'Note signée : son contenu ne change plus. Repassez-la en brouillon pour la corriger.' using errcode = '42501';
      end if;
    else
      new.cree_le := now();
    end if;

    -- Dates d'étape posées si elles manquent
    if new.statut in ('signee', 'validee', 'payee', 'archivee') then new.signe_le := coalesce(new.signe_le, current_date); end if;
    if new.statut in ('validee', 'payee', 'archivee') then new.valide_le := coalesce(new.valide_le, current_date); end if;
    if new.statut = 'payee' then new.paye_le := coalesce(new.paye_le, current_date); end if;
  end if;

  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : qui, quelle note, quelle étape, quels champs ; jamais les montants ni les lignes
create or replace function droits.ndf_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_champs  jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb) into v_champs
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par') and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_champs = '[]'::jsonb then return null; end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name,
          jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'numero', v_ligne -> 'numero',
                                               'statut', v_ligne -> 'statut', 'champs', v_champs)));
  return null;
end;
$$;

create trigger notes_de_frais_avant before insert or update on public.notes_de_frais
  for each row execute function droits.ndf_avant();
create trigger notes_de_frais_journal after insert or update or delete on public.notes_de_frais
  for each row execute function droits.ndf_journal();
create trigger notes_de_frais_reglages_avant before insert or update on public.notes_de_frais_reglages
  for each row execute function droits.ndf_avant();
create trigger notes_de_frais_reglages_journal after insert or update or delete on public.notes_de_frais_reglages
  for each row execute function droits.ndf_journal();

-- ===========================================================================
-- 4. Numéro suivant : NDF-AAAA-NNN (écriture compta seulement)
-- ===========================================================================
create or replace function public.prochain_numero_ndf(annee int)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_max int;
begin
  if not droits.peut('compta', 'ecriture') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if annee is null or annee not between 2000 and 2999 then
    raise exception 'Année invalide' using errcode = '22023';
  end if;
  select max(substring(numero from '^NDF-[0-9]{4}-([0-9]{3,4})$')::int) into v_max
    from public.notes_de_frais where numero like 'NDF-' || annee || '-%';
  return 'NDF-' || annee || '-' || lpad((coalesce(v_max, 0) + 1)::text, 3, '0');
end;
$$;

-- ===========================================================================
-- 5. Qui peut quoi (RLS) : rubrique compta
-- ===========================================================================
alter table public.notes_de_frais          enable row level security;
alter table public.notes_de_frais_reglages enable row level security;

create policy notes_de_frais_lecture on public.notes_de_frais for select to authenticated
  using ((select public.peut('compta', 'lecture')));
create policy notes_de_frais_ajout on public.notes_de_frais for insert to authenticated
  with check ((select public.peut('compta', 'ecriture')));
create policy notes_de_frais_modif on public.notes_de_frais for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
-- Supprimer : un brouillon (écriture compta) ; toute autre note : admin complet
create policy notes_de_frais_suppr on public.notes_de_frais for delete to authenticated
  using (((select public.peut('compta', 'ecriture')) and statut = 'brouillon') or (select public.est_admin_complet()));

create policy notes_de_frais_reglages_lecture on public.notes_de_frais_reglages for select to authenticated
  using ((select public.peut('compta', 'lecture')));
create policy notes_de_frais_reglages_modif on public.notes_de_frais_reglages for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));

-- Journal : l'historique des notes de frais n'est lu que par l'admin complet
create policy journal_ndf_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('notes_de_frais', 'notes_de_frais_reglages'));

-- ===========================================================================
-- 6. Fichiers : bucket privé « compta »
--    ndf/<id de la note>/<fichier>  la note (PDF) et ses justificatifs
--    reglages/<fichier>             le logo de l'en-tête
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compta', 'compta', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_compta_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'lecture')));
create policy "flore_compta_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')));
create policy "flore_compta_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')))
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')));
create policy "flore_compta_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')));

-- ===========================================================================
-- 7. La ligne de réglages, vide (remplie ensuite dans la base, jamais dans ce dépôt)
-- ===========================================================================
insert into public.notes_de_frais_reglages (id) values (true) on conflict (id) do nothing;

-- ===========================================================================
-- 8. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.ndf_iban_present(text), droits.ndf_avant(), droits.ndf_journal(),
  public.prochain_numero_ndf(int) from public, anon;
grant execute on function droits.ndf_iban_present(text), public.prochain_numero_ndf(int) to authenticated;
grant execute on function public.prochain_numero_ndf(int) to service_role;

grant select, insert, update, delete on public.notes_de_frais to authenticated;
grant select, update on public.notes_de_frais_reglages to authenticated;
grant all on public.notes_de_frais, public.notes_de_frais_reglages to service_role;

alter publication supabase_realtime add table public.notes_de_frais;

-- ======================================================================
-- 20261210213500_association_rib.sql
-- ======================================================================
-- FLORE 2027 · QG · RIB de l'association, à copier d'un clic (décision de Morgan du 10/12/2026)
-- Seule table où l'IBAN complet de l'association est autorisé. Lecture et écriture : admins complets seulement.
-- Aucun journal sur cette table (le journal ne doit jamais contenir d'IBAN). L'IBAN personnel des notes de frais reste hors base.

create table if not exists public.association_rib (
  id         uuid primary key default gen_random_uuid(),
  libelle    text not null check (char_length(libelle) between 1 and 120),
  banque     text not null check (char_length(banque) between 1 and 120),
  titulaire  text not null default 'MG ENTERTAINMENT' check (char_length(titulaire) between 1 and 120),
  iban       text not null,
  bic        text,
  principal  boolean not null default false,
  actif      boolean not null default true,
  ordre      integer not null default 0,
  maj_le     timestamptz not null default now(),
  maj_par    text
);

create unique index if not exists association_rib_un_principal on public.association_rib (principal) where principal and actif;

create or replace function droits.association_rib_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v text;
  n text := '';
  c text;
  i int;
begin
  new.iban := upper(regexp_replace(coalesce(new.iban, ''), '\s', '', 'g'));
  if new.iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then
    raise exception 'IBAN : format invalide.' using errcode = '22023';
  end if;
  -- clé de contrôle (modulo 97)
  v := substr(new.iban, 5) || substr(new.iban, 1, 4);
  for i in 1 .. char_length(v) loop
    c := substr(v, i, 1);
    n := n || case when c ~ '[0-9]' then c else (ascii(c) - 55)::text end;
  end loop;
  if (n::numeric % 97) <> 1 then
    raise exception 'IBAN : clé de contrôle fausse.' using errcode = '22023';
  end if;
  if new.bic is not null then
    new.bic := nullif(upper(regexp_replace(new.bic, '\s', '', 'g')), '');
    if new.bic is not null and new.bic !~ '^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$' then
      raise exception 'BIC : format invalide.' using errcode = '22023';
    end if;
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'service');
  return new;
end $$;

drop trigger if exists association_rib_a_controler on public.association_rib;
create trigger association_rib_a_controler before insert or update on public.association_rib
  for each row execute function droits.association_rib_controler();

alter table public.association_rib enable row level security;

create policy association_rib_lecture on public.association_rib for select to authenticated
  using ((select public.est_admin_complet()));
create policy association_rib_ajout on public.association_rib for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy association_rib_modif on public.association_rib for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy association_rib_suppr on public.association_rib for delete to authenticated
  using ((select public.est_admin_complet()));

revoke all on public.association_rib from anon, public;
grant select, insert, update, delete on public.association_rib to authenticated;
grant all on public.association_rib to service_role;
revoke execute on function droits.association_rib_controler() from public, anon;
grant execute on function droits.association_rib_controler() to authenticated, service_role;

-- ======================================================================
-- 20261210222000_dossier_sans_envoi.sql
-- ======================================================================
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

-- ======================================================================
-- 20261210224000_exposants_code_promo.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · Code promo de billetterie (Weezevent) par exposant
-- Morgan crée lui-même un code promo par exposant dans Weezevent, puis le recopie dans la fiche (Dashboard, onglet Exposants).
-- L'exposant le voit dans « Ma communication » pour le partager à sa communauté.
--
-- 1. Deux colonnes sur exposants :
--    code_promo      : le code tel qu'il existe dans Weezevent, normalisé (espaces retirés aux bords, majuscules) ;
--                      lettres A à Z, chiffres et tiret seulement, de 3 à 30 caractères ; un code n'appartient qu'à une structure.
--    code_promo_note : ce que donne le code, en une phrase courte (140 caractères au plus), par exemple « 10 % sur le billet adulte ».
-- 2. Écriture : l'équipe FLORE et le comité qui ont l'écriture sur l'exposant (peut_modifier_exposant, comme toutes les colonnes
--    de exposants, par la règle exposants_modif_admin). Claude en SQL direct (sans compte connecté) aussi.
--    L'exposant le lit dans sa fiche (espace_lire, prive.fiche_json renvoie toute la ligne sauf les champs internes) et ne
--    peut pas le changer : espace_enregistrer refuse ces champs, et un trigger refuse tout changement venant d'un compte
--    qui n'a pas l'écriture sur cet exposant (défense en profondeur, quel que soit le chemin).
-- 3. anon : rien (aucun droit sur exposants, aucune nouvelle fonction appelable).
-- Le code n'entre pas dans la fiche publique (prive.contenu_public inchangé).

-- ===========================================================================
-- 1. Colonnes
-- ===========================================================================
alter table public.exposants
  add column code_promo      text check (code_promo is null or (code_promo ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' and char_length(code_promo) between 3 and 30)),
  add column code_promo_note text check (code_promo_note is null or char_length(code_promo_note) <= 140);

create unique index exposants_code_promo_unique on public.exposants (code_promo) where code_promo is not null;

comment on column public.exposants.code_promo is
  'Code promo de billetterie créé par FLORE dans Weezevent pour cet exposant (majuscules, chiffres, tiret). Écrit par l''équipe qui a l''écriture sur l''exposant, lu par l''exposant dans Ma communication.';
comment on column public.exposants.code_promo_note is
  'Ce que donne le code promo, en une phrase courte, affichée sous le code dans l''espace exposant.';

-- ===========================================================================
-- 2. Normalisation, messages clairs, et refus de tout changement par l'exposant
-- ===========================================================================
create or replace function prive.exposants_code_promo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := public.email_connecte();
begin
  -- Un compte connecté sans l'écriture sur cet exposant (l'exposant lui-même, par exemple) ne touche pas au code
  if tg_op = 'UPDATE'
     and (new.code_promo is distinct from old.code_promo or new.code_promo_note is distinct from old.code_promo_note)
     and v_email is not null
     and not public.peut_modifier_exposant(new.id) then
    raise exception 'Le code promo est attribué par l''équipe FLORE : il ne se modifie pas depuis votre espace.' using errcode = '42501';
  end if;

  new.code_promo := nullif(upper(btrim(coalesce(new.code_promo, ''))), '');
  new.code_promo_note := nullif(btrim(coalesce(new.code_promo_note, '')), '');

  if new.code_promo is not null
     and not (new.code_promo ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' and char_length(new.code_promo) between 3 and 30) then
    raise exception 'Code promo invalide : de 3 à 30 caractères, lettres sans accent, chiffres et tiret seulement (par exemple FLORE-BISCUIT10).';
  end if;
  if new.code_promo_note is not null and char_length(new.code_promo_note) > 140 then
    raise exception 'La note du code promo dépasse 140 caractères.';
  end if;
  if new.code_promo is not null
     and exists (select 1 from public.exposants x where x.code_promo = new.code_promo and x.id <> new.id) then
    raise exception 'Ce code promo est déjà attribué à une autre structure.';
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_code_promo() from public, anon, authenticated;

create trigger exposants_code_promo before insert or update of code_promo, code_promo_note on public.exposants
  for each row execute function prive.exposants_code_promo();

-- ===========================================================================
-- 3. L'exposant enregistre sa fiche : les champs du code promo sont refusés avec un message clair
--    (prive.dossier_enregistrer ne les connaît d'ailleurs dans aucune section)
-- ===========================================================================
create or replace function public.espace_enregistrer(p_section text, p_donnees jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_donnees) = 'object' and p_donnees ?| array['code_promo', 'code_promo_note'] then
    raise exception 'Le code promo est attribué par l''équipe FLORE : il ne se modifie pas depuis votre espace.' using errcode = '42501';
  end if;
  return prive.dossier_enregistrer(public.mon_exposant_id(), p_section, p_donnees, false);
end;
$$;
revoke execute on function public.espace_enregistrer(text, jsonb) from public, anon;
grant execute on function public.espace_enregistrer(text, jsonb) to authenticated;

-- ======================================================================
-- 20261210230000_qg_implantation.sql
-- ======================================================================
-- FLORE 2027 · QG · Implantation en vigueur : ImplantCAD, source unique du plan
-- Remplace l'import ponctuel de l'indice H par un lien permanent. Le plan que Morgan enregistre dans ImplantCAD
-- (le projet désigné « plan en vigueur ») est publié ici à chaque enregistrement :
--   * public.implantation : une seule ligne, la copie lisible du plan en vigueur (objets ImplantCAD, site, calques,
--     indice, révision). Plan FLORE 2027 et Scène 3D la lisent au chargement et se mettent à jour en direct.
--   * public.emplacements : mis à jour dans la même transaction par implantation_publier(), un numéro par stand,
--     loge, bar ou zone d'activation.
-- Règles de la publication :
--   * l'attribution (exposant_id, statut) n'est jamais écrasée : déplacer ou redimensionner un stand ne change
--     que sa géométrie et ses caractéristiques (hall, type, libellé, eau, kW, phase) ;
--   * un emplacement absent du plan et sans structure passe en « retire » (rien n'est supprimé) ;
--   * un emplacement absent du plan mais attribué à une structure n'est ni retiré ni effacé : il est marqué
--     hors_plan (signalé dans le QG) et garde sa structure, son statut et son numéro sur la fiche ;
--   * une révision plus ancienne que celle déjà publiée est refusée.
--   * public.zones : les zones d'accès (accréditations) dessinées dans ImplantCAD, un code stable par zone
--     ('public', 'backstage', 'scene', 'montage', d'autres à ajouter). La publication met à jour leur géométrie ;
--     une zone qui n'est plus dessinée garde sa ligne (code, libellé, couleur) avec une géométrie vide.
--     Lue par Plan FLORE 2027, Scène 3D et, plus tard, Invitations et accréditations (bracelets).
-- Lecture : rubrique plan, technique (Scène 3D) ou exposants (est_admin) ; zones : aussi invitations.
-- Publication : plan en écriture. Anon : rien. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Le plan en vigueur
-- ===========================================================================
create table public.implantation (
  id          text primary key default 'vigueur' check (id = 'vigueur'),
  projet      text not null check (projet ~ '^[A-Za-z0-9_-]{1,64}$'),   -- identifiant du projet ImplantCAD (outils_docs, chemin projects)
  nom         text check (char_length(nom) <= 200),
  rev         integer not null default 0 check (rev >= 0),              -- révision ImplantCAD publiée
  indice      text check (char_length(indice) <= 10),
  site        jsonb not null default '{}'::jsonb check (jsonb_typeof(site) = 'object'),
  calques     jsonb not null default '[]'::jsonb check (jsonb_typeof(calques) = 'array'),
  objets      jsonb not null default '[]'::jsonb check (jsonb_typeof(objets) = 'array' and octet_length(objets::text) <= 4000000),
  bilan       jsonb not null default '{}'::jsonb check (jsonb_typeof(bilan) = 'object'),
  publie_le   timestamptz not null default now(),
  publie_par  text
);

-- Zones d'accès : code stable, libellé et couleur gérés dans le QG, géométrie publiée depuis ImplantCAD.
-- geometrie = [{ "pts": [[x, y], …] }, …] en mètres, dans le repère ImplantCAD (le même que emplacements.x / y).
create table public.zones (
  code        text primary key check (code ~ '^[a-z][a-z0-9_-]{0,31}$'),
  libelle     text not null check (char_length(btrim(libelle)) between 1 and 80),
  description text check (char_length(description) <= 300),
  couleur     text not null default '#7D8B99' check (couleur ~ '^#[0-9A-Fa-f]{6}$'),
  geometrie   jsonb not null default '[]'::jsonb check (jsonb_typeof(geometrie) = 'array' and octet_length(geometrie::text) <= 200000),
  surface     numeric(10, 2) check (surface >= 0),
  ordre       integer not null default 100,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);

insert into public.zones (code, libelle, description, couleur, ordre) values
  ('public',    'Public',                 'Espaces ouverts au public',                 '#3A8F5C', 10),
  ('backstage', 'Backstage et loges',     'Loges, catering artistes, coulisses',       '#9B3D5A', 20),
  ('scene',     'Scène et régie',         'Plateau, régie son et lumière',             '#C9971C', 30),
  ('montage',   'Montage et exposants',   'Accès exposants et montage, dès 8 h',       '#5A6B7B', 40);

-- Emplacement attribué mais absent du plan en vigueur : signalé, jamais effacé
alter table public.emplacements
  add column hors_plan    boolean not null default false,
  add column hors_plan_le timestamptz;

-- ===========================================================================
-- 2. Déclencheurs
-- ===========================================================================
-- Statut cohérent avec l'attribution (comme avant), plus : un emplacement hors plan qu'on libère passe en « retire »
create or replace function droits.emplacements_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.exposant_id is null and new.statut in ('option', 'attribue') then
    new.statut := 'libre';
  elsif new.exposant_id is not null and new.statut = 'libre' then
    new.statut := 'option';
  end if;
  if new.hors_plan and new.exposant_id is null then
    new.hors_plan := false;
    new.hors_plan_le := null;
    new.statut := 'retire';
  elsif not new.hors_plan then
    new.hors_plan_le := null;
  elsif new.hors_plan_le is null then
    new.hors_plan_le := now();
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create or replace function droits.implantation_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.publie_le := now();
  new.publie_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : une ligne par publication, sans les objets
create or replace function droits.implantation_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.journal (qui, action, section, details)
  values (coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'implantation',
          jsonb_strip_nulls(jsonb_build_object(
            'projet', case when tg_op = 'DELETE' then old.projet else new.projet end,
            'rev', case when tg_op = 'DELETE' then old.rev else new.rev end,
            'indice', case when tg_op = 'DELETE' then old.indice else new.indice end,
            'objets', case when tg_op = 'DELETE' then null else jsonb_array_length(new.objets) end,
            'bilan', case when tg_op = 'DELETE' then null else new.bilan - 'inchanges' end)));
  return null;
end;
$$;

create or replace function droits.zones_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.libelle := btrim(new.libelle);
  if tg_op = 'INSERT' then new.cree_le := now(); else new.cree_le := old.cree_le; end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create trigger zones_avant before insert or update on public.zones
  for each row execute function droits.zones_avant();

create trigger implantation_avant before insert or update on public.implantation
  for each row execute function droits.implantation_avant();
create trigger implantation_journal after insert or update or delete on public.implantation
  for each row execute function droits.implantation_journal();

-- Emplacements voulus, normalisés comme la table (numéros invalides écartés, valeurs hors liste ramenées à « autre »)
create or replace function droits.implantation_voulu(p jsonb)
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric)
language sql
immutable
set search_path = ''
as $$
  select distinct on (upper(btrim(e.key)))
         upper(btrim(e.key)),
         case when r.hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre') then r.hall else 'autre' end,
         case when r.type in ('exposant', 'partenaire', 'activation', 'loge', 'bar', 'autre') then r.type else 'autre' end,
         nullif(left(btrim(coalesce(r.libelle, '')), 200), ''),
         round(r.largeur, 2), round(r.profondeur, 2), round(r.surface, 2),
         case when r.phase ~ '^P[0-9]$' then r.phase end,
         coalesce(r.eau, false),
         nullif(round(r.kw, 2), 0),
         round(r.x, 2), round(r.y, 2), coalesce(round(r.rotation, 2), 0)
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
    cross join lateral jsonb_to_record(case when jsonb_typeof(e.value) = 'object' then e.value else '{}'::jsonb end)
         as r(hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
              phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric)
   where upper(btrim(e.key)) ~ '^[A-Z0-9][A-Z0-9-]{0,29}$'
   order by upper(btrim(e.key)), e.key
$$;

-- Zones d'accès voulues : [{ code, libelle, couleur, geometrie, surface }, …], codes invalides écartés
create or replace function droits.implantation_zones(p jsonb)
returns table (code text, libelle text, couleur text, geometrie jsonb, surface numeric)
language sql
immutable
set search_path = ''
as $$
  select distinct on (lower(btrim(z->>'code')))
         lower(btrim(z->>'code')),
         nullif(left(btrim(coalesce(z->>'libelle', '')), 80), ''),
         case when z->>'couleur' ~ '^#[0-9A-Fa-f]{6}$' then z->>'couleur' end,
         case when jsonb_typeof(z->'geometrie') = 'array' then z->'geometrie' else '[]'::jsonb end,
         case when z->>'surface' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then round((z->>'surface')::numeric, 2) end
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) z
   where jsonb_typeof(z) = 'object' and lower(btrim(coalesce(z->>'code', ''))) ~ '^[a-z][a-z0-9_-]{0,31}$'
   order by lower(btrim(z->>'code'))
$$;

-- ===========================================================================
-- 3. Publication : implantation_publier(plan, emplacements, simuler, zones)
--   p_plan         : { projet, nom, rev, indice, site, calques, objets }
--   p_emplacements : { "B-12": { hall, type, libelle, largeur, profondeur, surface, phase, eau, kw, x, y, rotation }, … }
--                    (calculés dans le QG à partir des objets, mêmes règles que l'import de l'indice H)
--   p_simuler      : vrai = renvoie seulement le bilan, rien n'est écrit
--   p_zones        : zones d'accès dessinées [{ code, libelle, couleur, geometrie, surface }, …] ; null = zones
--                    inchangées. Une zone connue qui n'est plus dessinée garde sa ligne, géométrie vidée.
-- Renvoie le bilan : maj, ajouts, retires, hors_plan [{num, exposant_id, statut, nouveau}], revenus, invalides,
-- inchanges, total, zones (codes dessinés), zones_vides (codes dont la géométrie est retirée). SECURITY INVOKER : les règles RLS s'appliquent, en plus du contrôle explicite.
-- ===========================================================================
create or replace function public.implantation_publier(p_plan jsonb, p_emplacements jsonb, p_simuler boolean default false,
                                                       p_zones jsonb default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_projet   text := btrim(coalesce(p_plan->>'projet', ''));
  v_rev      integer;
  v_indice   text := nullif(btrim(coalesce(p_plan->>'indice', '')), '');
  v_actuel   record;
  v_maj      text[];
  v_ajouts   text[];
  v_retires  text[];
  v_revenus  text[];
  v_invalid  text[];
  v_hors     jsonb;
  v_inchang  integer;
  v_total    integer;
  v_bilan    jsonb;
  v_note     text;
  v_zones    jsonb;
  v_zvides   jsonb;
begin
  if not (public.peut('plan', 'ecriture') or current_user = 'service_role') then
    raise exception 'Publication du plan réservée à l''écriture sur le plan' using errcode = '42501';
  end if;
  if v_projet !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'Projet ImplantCAD invalide' using errcode = '22023';
  end if;
  if p_emplacements is null or jsonb_typeof(p_emplacements) <> 'object' then
    raise exception 'Liste des emplacements invalide' using errcode = '22023';
  end if;
  if coalesce(p_plan->>'rev', '0') !~ '^[0-9]{1,9}$' then
    raise exception 'Révision invalide' using errcode = '22023';
  end if;
  v_rev := coalesce(p_plan->>'rev', '0')::integer;

  select projet, rev into v_actuel from public.implantation where id = 'vigueur' for update;
  if found and v_actuel.projet = v_projet and v_actuel.rev > v_rev then
    raise exception 'Une révision plus récente de ce plan est déjà publiée (rév. %)', v_actuel.rev using errcode = '40001';
  end if;

  select coalesce(array_agg(e.key order by e.key), '{}') into v_invalid
    from jsonb_each(p_emplacements) e where upper(btrim(e.key)) !~ '^[A-Z0-9][A-Z0-9-]{0,29}$';
  select count(*) into v_total from droits.implantation_voulu(p_emplacements);

  select coalesce(array_agg(v.num order by v.num), '{}') into v_ajouts
    from droits.implantation_voulu(p_emplacements) v where not exists (select 1 from public.emplacements m where m.num = v.num);

  select coalesce(array_agg(v.num order by v.num) filter (where m.statut = 'retire' or m.hors_plan
              or m.hall is distinct from v.hall or m.type is distinct from v.type or m.libelle is distinct from v.libelle
              or m.largeur is distinct from v.largeur or m.profondeur is distinct from v.profondeur or m.surface is distinct from v.surface
              or m.phase is distinct from v.phase or m.eau is distinct from v.eau or m.kw is distinct from v.kw
              or m.x is distinct from v.x or m.y is distinct from v.y or m.rotation is distinct from v.rotation
              or (v_indice is not null and m.indice is distinct from v_indice)), '{}'),
         coalesce(array_agg(v.num order by v.num) filter (where m.statut = 'retire' or m.hors_plan), '{}')
    into v_maj, v_revenus
    from droits.implantation_voulu(p_emplacements) v join public.emplacements m on m.num = v.num;
  v_inchang := v_total - cardinality(v_ajouts) - cardinality(v_maj);

  select coalesce(array_agg(m.num order by m.num), '{}') into v_retires
    from public.emplacements m
   where m.statut <> 'retire' and m.exposant_id is null
     and not exists (select 1 from droits.implantation_voulu(p_emplacements) v where v.num = m.num);

  select coalesce(jsonb_agg(jsonb_build_object('num', m.num, 'exposant_id', m.exposant_id, 'statut', m.statut, 'nouveau', not m.hors_plan) order by m.num), '[]'::jsonb)
    into v_hors
    from public.emplacements m
   where m.statut <> 'retire' and m.exposant_id is not null
     and not exists (select 1 from droits.implantation_voulu(p_emplacements) v where v.num = m.num);

  if p_zones is not null and jsonb_typeof(p_zones) <> 'array' then
    raise exception 'Liste des zones invalide' using errcode = '22023';
  end if;
  if p_zones is not null then
    select coalesce(jsonb_agg(z.code order by z.code), '[]'::jsonb) into v_zones from droits.implantation_zones(p_zones) z;
    select coalesce(jsonb_agg(z.code order by z.code), '[]'::jsonb) into v_zvides
      from public.zones z
     where z.geometrie <> '[]'::jsonb and not exists (select 1 from droits.implantation_zones(p_zones) v where v.code = z.code);
  end if;

  v_bilan := jsonb_build_object('projet', v_projet, 'rev', v_rev, 'indice', v_indice, 'total', v_total,
    'maj', to_jsonb(v_maj), 'ajouts', to_jsonb(v_ajouts), 'retires', to_jsonb(v_retires), 'hors_plan', v_hors,
    'revenus', to_jsonb(v_revenus), 'invalides', to_jsonb(v_invalid), 'inchanges', v_inchang, 'simulation', coalesce(p_simuler, false))
    || case when p_zones is null then '{}'::jsonb else jsonb_build_object('zones', v_zones, 'zones_vides', v_zvides) end;
  if coalesce(p_simuler, false) then
    return v_bilan;
  end if;

  -- Géométrie et caractéristiques : jamais exposant_id ; le statut ne change que pour un emplacement qui revient
  update public.emplacements m
     set hall = v.hall, type = v.type, libelle = v.libelle, largeur = v.largeur, profondeur = v.profondeur,
         surface = v.surface, phase = v.phase, eau = v.eau, kw = v.kw, x = v.x, y = v.y, rotation = v.rotation,
         indice = coalesce(v_indice, m.indice),
         statut = case when m.statut = 'retire' then (case when m.exposant_id is null then 'libre' else 'option' end) else m.statut end,
         hors_plan = false
    from droits.implantation_voulu(p_emplacements) v
   where m.num = v.num and m.num = any(v_maj);

  v_note := 'Ajout ImplantCAD' || coalesce(' indice ' || v_indice, '') || ' rév. ' || v_rev || ' du ' || to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY');
  insert into public.emplacements (num, hall, type, libelle, largeur, profondeur, surface, phase, eau, kw, x, y, rotation, indice, note)
  select v.num, v.hall, v.type, v.libelle, v.largeur, v.profondeur, v.surface, v.phase, v.eau, v.kw, v.x, v.y, v.rotation,
         coalesce(v_indice, 'H'), v_note
    from droits.implantation_voulu(p_emplacements) v where v.num = any(v_ajouts);

  update public.emplacements set statut = 'retire' where num = any(v_retires);
  update public.emplacements set hors_plan = true
   where hors_plan = false and num in (select h->>'num' from jsonb_array_elements(v_hors) h);

  -- Zones d'accès : géométrie publiée, libellé et couleur du QG gardés pour une zone connue
  if p_zones is not null then
    insert into public.zones (code, libelle, couleur, geometrie, surface)
    select v.code, coalesce(v.libelle, v.code), coalesce(v.couleur, '#7D8B99'), v.geometrie, v.surface
      from droits.implantation_zones(p_zones) v
    on conflict (code) do update set geometrie = excluded.geometrie, surface = excluded.surface
     where public.zones.geometrie is distinct from excluded.geometrie or public.zones.surface is distinct from excluded.surface;
    update public.zones set geometrie = '[]'::jsonb, surface = null
     where code in (select c from jsonb_array_elements_text(v_zvides) c);
  end if;

  insert into public.implantation (id, projet, nom, rev, indice, site, calques, objets, bilan)
  values ('vigueur', v_projet, nullif(left(btrim(coalesce(p_plan->>'nom', '')), 200), ''), v_rev, v_indice,
          case when jsonb_typeof(p_plan->'site') = 'object' then p_plan->'site' else '{}'::jsonb end,
          case when jsonb_typeof(p_plan->'calques') = 'array' then p_plan->'calques' else '[]'::jsonb end,
          case when jsonb_typeof(p_plan->'objets') = 'array' then p_plan->'objets' else '[]'::jsonb end,
          v_bilan)
  on conflict (id) do update
     set projet = excluded.projet, nom = excluded.nom, rev = excluded.rev, indice = excluded.indice,
         site = excluded.site, calques = excluded.calques, objets = excluded.objets, bilan = excluded.bilan;

  return v_bilan;
end;
$$;

-- ===========================================================================
-- 4. Règles d'accès
-- ===========================================================================
alter table public.implantation enable row level security;

create policy implantation_lecture on public.implantation for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.peut('technique', 'lecture')) or (select public.est_admin()));
create policy implantation_ajout on public.implantation for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')));
create policy implantation_modif on public.implantation for update to authenticated
  using ((select public.peut('plan', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')));
create policy implantation_suppr on public.implantation for delete to authenticated
  using ((select public.est_admin_complet()));

alter table public.zones enable row level security;

-- Zones : lues aussi par Invitations et accréditations (attribution des zones aux bracelets)
create policy zones_lecture on public.zones for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.peut('invitations', 'lecture'))
         or (select public.peut('technique', 'lecture')) or (select public.est_admin()));
create policy zones_ajout on public.zones for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')));
create policy zones_modif on public.zones for update to authenticated
  using ((select public.peut('plan', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')));
create policy zones_suppr on public.zones for delete to authenticated
  using ((select public.est_admin_complet()));

revoke execute on function droits.implantation_avant(), droits.implantation_journal(), droits.implantation_voulu(jsonb),
  droits.implantation_zones(jsonb), droits.zones_avant() from public, anon;
grant execute on function droits.implantation_voulu(jsonb), droits.implantation_zones(jsonb) to authenticated;
revoke execute on function public.implantation_publier(jsonb, jsonb, boolean, jsonb) from public, anon;
grant execute on function public.implantation_publier(jsonb, jsonb, boolean, jsonb) to authenticated, service_role;
grant execute on function droits.implantation_avant(), droits.implantation_journal(), droits.implantation_voulu(jsonb),
  droits.implantation_zones(jsonb), droits.zones_avant() to service_role;
grant select, insert, update, delete on public.implantation to authenticated;
grant all on public.implantation to service_role;
grant select, insert, update, delete on public.zones to authenticated;
grant all on public.zones to service_role;

alter publication supabase_realtime add table public.implantation;
alter publication supabase_realtime add table public.zones;

-- ======================================================================
-- 20261210231000_qg_artistes_logistique.sql
-- ======================================================================
-- FLORE 2027 · QG · 15 · Artistes : logistique cloisonnée, documents, liste sans montants
-- Onglet Artistes de admin.flore-festival.fr (assets/artistes.js et assets/artistes-logistique.js du dépôt flore-admin).
-- Décision de Morgan du 10/12/2026 : les artistes se gèrent à un seul endroit, l'onglet Artistes.
--
--   rubrique « artistes_logistique »  la personne chargée des artistes : arrivées, départs, loges, repas,
--                                      hébergement, pointage (arrivé, balances faites, parti). Jamais un montant.
--   artistes_logistique               une ligne par artiste (artiste_id), hors du budget, avec sa propre RLS ;
--                                      tout montant y est refusé (les montants vont dans artistes_couts).
--   artistes_liste()                  nom, statut, scène, passage et balances de chaque artiste (lus dans
--                                      artistes.horaires), sans les notes ni les données libres : c'est ce que
--                                      voient la logistique et la technique, qui ne lisent plus la table artistes.
--   artistes (colonnes ajoutées)      contrat_etat (à envoyer, envoyé, signé), paiement_piece (facture ou GUSO),
--                                      sans_objet (pièces dont l'artiste n'a pas besoin) : la colonne « Ce qui manque »
--   artistes_couts (colonnes ajoutées) catégorie « charges », echeance et paye_le (paiement du cachet et des frais)
--   artistes_docs + bucket « artistes »  les documents d'un artiste : contrats, factures et devis (confidentiels,
--                                      rubrique artistes_contrats) rangés sous <artiste_id>/contrats/ ; rider,
--                                      feuille de route, visuels sous <artiste_id>/docs/ (rubrique artistes ;
--                                      la technique lit seulement les riders).
--
-- Cloisonnement par la base, pas par l'écran : quelqu'un qui n'a que « artistes_logistique » ne lit ni la table
-- artistes (ses notes contiennent des échéances de paiement), ni artistes_couts, ni les documents de l'outil
-- artistes ou artistes-budget, ni artistes_docs, même en appelant l'API REST directement.
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.
-- Aucune donnée ici (dépôt public) : la reprise des données existantes se fait par script local, hors dépôt.

-- ===========================================================================
-- 1. La nouvelle rubrique (13 rubriques)
-- ===========================================================================
alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association'));

-- mes_acces() : l'admin complet reçoit aussi la nouvelle rubrique
create or replace function droits.mes_acces()
returns table (rubrique text, cible text, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rubrique, null::text, 'ecriture'::text
    from unnest(array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                      'artistes_contrats', 'artistes_logistique', 'technique', 'equipes', 'invitations',
                      'compta', 'association']) as r(rubrique)
   where public.est_admin_complet()
  union all
  select a.rubrique, a.cible, a.niveau
    from public.acces a
    join public.membres m on m.email = a.email
   where m.email = public.email_connecte()
     and m.actif
     and not public.est_admin_complet()
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
-- Suivi de chaque artiste (ce qui manque) : rubrique artistes. Aucun montant : les montants restent dans artistes_couts.
alter table public.artistes
  add column contrat_etat   text not null default 'a_envoyer' check (contrat_etat in ('a_envoyer', 'envoye', 'signe', 'sans_objet')),
  add column paiement_piece text not null default 'a_recevoir' check (paiement_piece in ('a_recevoir', 'facture_recue', 'guso_declare', 'sans_objet')),
  add column sans_objet     text[] not null default '{}'
             check (sans_objet <@ array['rider', 'contrat', 'facture', 'hebergement', 'transport', 'bio_photo']::text[]);

-- L'argent des artistes : charges (GUSO…), échéance et date de paiement de chaque ligne
alter table public.artistes_couts drop constraint if exists artistes_couts_categorie_check;
alter table public.artistes_couts add constraint artistes_couts_categorie_check
  check (categorie in ('cachet', 'charges', 'hebergement', 'transport', 'repas', 'technique', 'partage', 'reserve', 'autre'));
alter table public.artistes_couts
  add column echeance date,
  add column paye_le  date;

create table public.artistes_logistique (
  artiste_id          uuid primary key references public.artistes (id) on delete cascade,
  arrivee_date        date,
  arrivee_heure       time,
  arrivee_moyen       text check (char_length(arrivee_moyen) <= 80),     -- train, voiture, avion…
  arrivee_lieu        text check (char_length(arrivee_lieu) <= 200),     -- gare, aéroport, entrée artistes…
  depart_date         date,
  depart_heure        time,
  depart_moyen        text check (char_length(depart_moyen) <= 80),
  depart_lieu         text check (char_length(depart_lieu) <= 200),
  loge                text check (char_length(loge) <= 300),
  repas               text check (char_length(repas) <= 600),
  regimes             text check (char_length(regimes) <= 400),          -- régimes alimentaires
  allergies           text check (char_length(allergies) <= 400),
  hebergement         text check (char_length(hebergement) <= 800),
  contact_nom         text check (char_length(contact_nom) <= 160),      -- contact sur place
  contact_tel         text check (char_length(contact_tel) <= 40),
  accompagnants       int not null default 0 check (accompagnants between 0 and 50),   -- nombre annoncé
  accompagnants_liste jsonb not null default '[]'::jsonb                             -- [{ nom, role, zone }] : futures accréditations
                      check (jsonb_typeof(accompagnants_liste) = 'array' and jsonb_array_length(accompagnants_liste) <= 50),
                      -- zone d'accès de l'accréditation : loges, backstage ou scene (export vers Invitations à venir)
  besoins_tech        text check (char_length(besoins_tech) <= 1200),    -- résumé ; le détail est dans le rider (Technique)
  notes               text check (char_length(notes) <= 4000),
  arrive_le           timestamptz,                                         -- pointage du jour J
  balances_faites_le  timestamptz,
  parti_le            timestamptz,
  cree_le             timestamptz not null default now(),
  maj_le              timestamptz not null default now(),
  maj_par             text
);

create table public.artistes_docs (
  id          uuid primary key default gen_random_uuid(),
  artiste_id  uuid not null references public.artistes (id) on delete cascade,
  categorie   text not null default 'autre'
              check (categorie in ('contrat', 'facture', 'devis', 'rider', 'feuille_de_route', 'bio', 'photo', 'visuel', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  date_doc    date,
  chemin      text unique check (chemin ~ '^[0-9a-f-]{36}/(contrats|docs)/[A-Za-z0-9._-]{1,160}$'),
              -- objet du bucket « artistes » : <artiste_id>/contrats/<fichier> (contrat, facture, devis)
              -- ou <artiste_id>/docs/<fichier> (rider, feuille de route, bio, photo, visuel, autre) ; vide : document attendu, pas encore de fichier
  type_mime   text check (type_mime in ('application/pdf', 'image/png', 'image/jpeg')),
  note        text check (char_length(note) <= 2000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check ((chemin is null) = (type_mime is null)),
  -- Le fichier est rangé chez son artiste, dans le dossier de sa confidentialité
  check (chemin is null
         or (split_part(chemin, '/', 1) = artiste_id::text
             and split_part(chemin, '/', 2) = case when categorie in ('contrat', 'facture', 'devis') then 'contrats' else 'docs' end))
);
create index artistes_docs_artiste on public.artistes_docs (artiste_id, ordre);

-- ===========================================================================
-- 3. Contrôles : aucun montant ni IBAN dans la logistique ; textes vides ramenés à null
-- ===========================================================================
create or replace function droits.artistes_logistique_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_textes text;
begin
  new.arrivee_moyen := nullif(btrim(new.arrivee_moyen), '');
  new.arrivee_lieu  := nullif(btrim(new.arrivee_lieu), '');
  new.depart_moyen  := nullif(btrim(new.depart_moyen), '');
  new.depart_lieu   := nullif(btrim(new.depart_lieu), '');
  new.loge          := nullif(btrim(new.loge), '');
  new.repas         := nullif(btrim(new.repas), '');
  new.regimes       := nullif(btrim(new.regimes), '');
  new.allergies     := nullif(btrim(new.allergies), '');
  new.hebergement   := nullif(btrim(new.hebergement), '');
  new.contact_nom   := nullif(btrim(new.contact_nom), '');
  new.contact_tel   := nullif(btrim(new.contact_tel), '');
  new.besoins_tech  := nullif(btrim(new.besoins_tech), '');
  new.notes         := nullif(btrim(new.notes), '');
  if tg_op = 'UPDATE' and new.artiste_id <> old.artiste_id then
    raise exception 'La logistique d''un artiste ne change pas d''artiste.' using errcode = '42501';
  end if;
  -- Accompagnants nommés : nom (obligatoire), rôle, zone d'accès ; rien d'autre
  if exists (select 1 from jsonb_array_elements(new.accompagnants_liste) e
              where jsonb_typeof(e) <> 'object'
                 or exists (select 1 from jsonb_object_keys(e) k where k not in ('nom', 'role', 'zone'))
                 or char_length(btrim(coalesce(e ->> 'nom', ''))) not between 1 and 160
                 or char_length(coalesce(e ->> 'role', '')) > 120
                 or coalesce(e ->> 'zone', 'loges') not in ('loges', 'backstage', 'scene')) then
    raise exception 'Accompagnant : un nom, un rôle et une zone (loges, backstage ou scène).' using errcode = '22023';
  end if;
  v_textes := concat_ws(' ', new.accompagnants_liste::text, new.arrivee_moyen, new.arrivee_lieu, new.depart_moyen, new.depart_lieu, new.loge, new.repas,
                        new.regimes, new.allergies, new.hebergement, new.contact_nom, new.contact_tel, new.besoins_tech, new.notes);
  -- Un montant (« 250 € », « 1 000 euros », « 2 k€ », « € 90 », « 300 EUR ») n'a rien à faire ici : la personne
  -- chargée des artistes ne doit jamais voir un montant. Il va dans le budget des artistes (artistes_couts).
  if v_textes ~* '[0-9][[:space:]]*k?€|€[[:space:]]*[0-9]|[0-9][[:space:]]*(\meuros?\M|\meur\M)' then
    raise exception 'Pas de montant dans la logistique : il va dans le budget des artistes.' using errcode = '22023';
  end if;
  if droits.contient_iban(v_textes) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function droits.artistes_docs_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.titre := btrim(new.titre);
  new.note := nullif(btrim(new.note), '');
  if droits.contient_iban(concat_ws(' ', new.titre, new.note)) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Journal (qui, quoi, quand, quel artiste) : la logistique n'a pas de colonne id, on note l'artiste
create or replace function droits.artistes_logistique_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur) into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then return null; end if;
    v_details := jsonb_build_object('artiste_id', new.artiste_id) || v_details;
  elsif tg_op = 'INSERT' then
    v_details := jsonb_strip_nulls(to_jsonb(new) - 'cree_le' - 'maj_le' - 'maj_par');
  else
    v_details := jsonb_build_object('artiste_id', old.artiste_id);
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal
create trigger artistes_logistique_a_controler before insert or update on public.artistes_logistique
  for each row execute function droits.artistes_logistique_controler();
create trigger artistes_logistique_avant before insert or update on public.artistes_logistique
  for each row execute function droits.socle_avant();
create trigger artistes_logistique_journal after insert or update or delete on public.artistes_logistique
  for each row execute function droits.artistes_logistique_journal();

create trigger artistes_docs_a_controler before insert or update on public.artistes_docs
  for each row execute function droits.artistes_docs_controler();
create trigger artistes_docs_avant before insert or update on public.artistes_docs
  for each row execute function droits.socle_avant();
create trigger artistes_docs_journal after insert or update or delete on public.artistes_docs
  for each row execute function droits.socle_journal();

-- ===========================================================================
-- 4. Qui peut quoi
-- ===========================================================================

-- Les artistes sans les notes ni les données libres : nom, statut, scène, passage, balances et line check (artistes.horaires).
-- Pour l'onglet Artistes, la logistique et la technique. Les horaires sont relus champ par champ (format contrôlé) :
-- rien d'autre du JSON ne sort.
create or replace function droits.artistes_liste()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               balance_jour text, balance_debut text, balance_fin text,
               passage_debut text, passage_fin text, passage_duree text, line_check text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut, a.scene, a.ordre,
         case a.horaires #>> '{bal,0}' when 'ven' then 'vendredi' when 'sam' then 'samedi' when 'line' then 'line_check' end,
         case when a.horaires #>> '{bal,1}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{bal,1}' end,
         case when a.horaires #>> '{bal,2}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{bal,2}' end,
         case when a.horaires #>> '{set,0}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{set,0}' end,
         case when a.horaires #>> '{set,1}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{set,1}' end,
         case when a.horaires #>> '{set,2}' !~ '[0-9][[:space:]]*k?€|€|\meuros?\M' then left(a.horaires #>> '{set,2}', 120) end,
         case when a.horaires ->> 'check' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'check' end
    from public.artistes a
   where droits.peut('artistes', 'lecture') or droits.peut('artistes_logistique', 'lecture') or droits.peut('technique', 'lecture')
   order by a.ordre, a.nom
$$;

create or replace function public.artistes_liste()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               balance_jour text, balance_debut text, balance_fin text,
               passage_debut text, passage_fin text, passage_duree text, line_check text)
language sql
stable
set search_path = ''
as $$
  select x.id, x.slug, x.nom, x.statut, x.scene, x.ordre, x.balance_jour, x.balance_debut, x.balance_fin,
         x.passage_debut, x.passage_fin, x.passage_duree, x.line_check
    from droits.artistes_liste() as x
$$;

-- Un document d'artiste : contrat, facture, devis = artistes_contrats ; le reste = artistes (ou artistes_contrats) ;
-- la technique lit les riders.
create or replace function droits.artistes_doc_permis(p_categorie text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_categorie in ('contrat', 'facture', 'devis') then droits.peut('artistes_contrats', p_niveau)
    else droits.peut('artistes', p_niveau) or droits.peut('artistes_contrats', p_niveau)
         or (p_niveau = 'lecture' and p_categorie = 'rider' and droits.peut('technique', 'lecture'))
  end
$$;

-- Un fichier du bucket « artistes » : <artiste_id>/contrats/… ou <artiste_id>/docs/…, chez un artiste qui existe.
-- Écriture : selon le dossier. Lecture : selon le dossier ; un rider s'ouvre aussi avec la technique.
create or replace function droits.artistes_fichier_permis(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.artistes a where a.id = droits.uuid_ou_null((storage.foldername(p_chemin))[1]))
     and case (storage.foldername(p_chemin))[2]
           when 'contrats' then droits.peut('artistes_contrats', p_niveau)
           when 'docs' then droits.peut('artistes', p_niveau) or droits.peut('artistes_contrats', p_niveau)
                         or (p_niveau = 'lecture' and droits.peut('technique', 'lecture')
                             and exists (select 1 from public.artistes_docs d where d.chemin = p_chemin and d.categorie = 'rider'))
           else false
         end
     and coalesce(array_length(storage.foldername(p_chemin), 1), 0) = 2
$$;

alter table public.artistes_logistique enable row level security;
alter table public.artistes_docs       enable row level security;

-- La logistique : la personne chargée des artistes, ou la rubrique artistes. Suppression : admin complet.
create policy artistes_logistique_lecture on public.artistes_logistique for select to authenticated
  using ((select public.peut('artistes_logistique', 'lecture')) or (select public.peut('artistes', 'lecture')));
create policy artistes_logistique_ajout on public.artistes_logistique for insert to authenticated
  with check ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')));
create policy artistes_logistique_modif on public.artistes_logistique for update to authenticated
  using ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')))
  with check ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')));
create policy artistes_logistique_suppr on public.artistes_logistique for delete to authenticated
  using ((select public.est_admin_complet()));

create policy artistes_docs_lecture on public.artistes_docs for select to authenticated
  using (droits.artistes_doc_permis(categorie, 'lecture'));
create policy artistes_docs_ajout on public.artistes_docs for insert to authenticated
  with check (droits.artistes_doc_permis(categorie, 'ecriture'));
create policy artistes_docs_modif on public.artistes_docs for update to authenticated
  using (droits.artistes_doc_permis(categorie, 'ecriture')) with check (droits.artistes_doc_permis(categorie, 'ecriture'));
create policy artistes_docs_suppr on public.artistes_docs for delete to authenticated
  using (droits.artistes_doc_permis(categorie, 'ecriture'));

-- La table artistes n'est plus lue par la technique : ses notes et données libres contiennent des échéances
-- de paiement et des éléments de contrat. La technique lit artistes_liste() (sans notes) et son rider.
drop policy if exists artistes_lecture on public.artistes;
create policy artistes_lecture on public.artistes for select to authenticated
  using ((select public.peut('artistes', 'lecture')));

-- Journal : l'historique de la logistique et des documents des artistes n'est lu que par l'admin complet
create policy journal_artistes_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('artistes_logistique', 'artistes_docs'));

-- ===========================================================================
-- 5. Fichiers : bucket privé « artistes »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('artistes', 'artistes', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_artistes_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'lecture'));
create policy "flore_artistes_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));
create policy "flore_artistes_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'))
  with check (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));
create policy "flore_artistes_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));

-- ===========================================================================
-- 6. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.mes_acces(), droits.artistes_logistique_controler(), droits.artistes_docs_controler(),
  droits.artistes_logistique_journal(), droits.artistes_liste(), public.artistes_liste(),
  droits.artistes_doc_permis(text, text), droits.artistes_fichier_permis(text, text) from public, anon;
grant execute on function droits.mes_acces(), droits.artistes_liste(), public.artistes_liste(),
  droits.artistes_doc_permis(text, text), droits.artistes_fichier_permis(text, text) to authenticated;

grant select, insert, update, delete on public.artistes_logistique, public.artistes_docs to authenticated;
grant all on public.artistes_logistique, public.artistes_docs to service_role;
grant execute on function public.artistes_liste() to service_role;

alter publication supabase_realtime add table public.artistes_logistique, public.artistes_docs;

-- ======================================================================
-- 20261210234000_signatures_documents.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · Signature électronique simple des documents FLORE
-- L'exposant lit, accepte et signe (au doigt ou à la souris) les documents que FLORE lui soumet : CGV, règlement,
-- charte alimentaire, engagements. Le Dashboard (onglet Exposants) voit qui a signé quoi, quand, et quelle version.
--
-- 1. documents_a_signer : les documents gérés par FLORE (texte en markdown ou PDF du bucket « signatures »).
--    Écriture : admin complet ou écriture sur toute la rubrique exposants. Lecture : l'équipe exposants (lecture),
--    et chaque exposant connecté, seulement pour les documents actifs. Un document vide ne peut pas être activé.
--    La base calcule l'empreinte SHA-256 du texte (pour un PDF : celle du fichier, calculée à l'envoi).
-- 2. documents_a_signer_versions : chaque version publiée, gardée telle quelle. Modifier le texte d'une version déjà
--    signée crée la version suivante (à signer de nouveau) ; tant que personne ne l'a signée, elle est corrigée sur place.
--    Une version signée ne change plus et ne se supprime plus (un document signé ne se supprime donc pas : on le désactive).
-- 3. signatures : une ligne par exposant, document et version. Inaltérable : aucune modification par personne ;
--    suppression par l'admin complet seulement. L'exposant ne voit que les siennes, l'équipe exposants toutes.
--    Écriture uniquement par espace_signer() (SECURITY DEFINER), qui vérifie la version et l'empreinte lues,
--    la case « J'ai lu et j'accepte » et l'image de la signature déposée dans le dossier de l'exposant.
--    Signer reste possible après la date de fiche figée : une signature n'est pas une modification de la fiche.
-- 4. Bucket privé « signatures » : documents/<id du document>/<fichier>.pdf (équipe en écriture) et
--    exposants/<id de l'exposant>/<fichier>.png (l'image de chaque signature, déposée par l'exposant, jamais remplacée).
-- 5. anon : rien. Aucune donnée réelle : deux documents vides et inactifs, à rédiger puis activer dans le Dashboard.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.documents_a_signer (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  titre          text not null check (char_length(titre) between 2 and 200),
  version        integer not null default 1 check (version >= 1),
  contenu        text check (char_length(contenu) <= 200000),             -- markdown (ou null si le document est un PDF)
  pdf_chemin     text check (pdf_chemin ~ '^documents/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}\.pdf$'),
  pdf_empreinte  text check (pdf_empreinte ~ '^[0-9a-f]{64}$'),           -- SHA-256 du fichier PDF, calculée à l'envoi
  empreinte      text check (empreinte ~ '^[0-9a-f]{64}$'),               -- SHA-256 de ce qui est signé (calculée par la base)
  obligatoire    boolean not null default true,
  actif          boolean not null default false,
  ordre          integer not null default 0,
  publie_le      timestamptz,                                              -- date de la version en cours
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now(),
  maj_par        text,
  constraint documents_a_signer_une_source check (contenu is null or pdf_chemin is null),
  constraint documents_a_signer_actif_rempli check (not actif or empreinte is not null)
);
comment on table public.documents_a_signer is
  'Documents que FLORE fait signer aux exposants (CGV, règlement, charte, engagements). Modifier le texte d''une version signée crée la version suivante.';

create table public.documents_a_signer_versions (
  document_id  uuid not null references public.documents_a_signer (id) on delete cascade,
  version      integer not null check (version >= 1),
  titre        text not null,
  contenu      text,
  pdf_chemin   text,
  empreinte    text check (empreinte ~ '^[0-9a-f]{64}$'),
  publie_le    timestamptz not null default now(),
  publie_par   text,
  primary key (document_id, version)
);
comment on table public.documents_a_signer_versions is
  'Chaque version d''un document à signer, gardée telle quelle : une version signée ne change plus.';

create table public.signatures (
  id                  uuid primary key default gen_random_uuid(),
  exposant_id         uuid not null references public.exposants (id) on delete cascade,
  document_id         uuid not null,
  version             integer not null,
  titre               text not null,                                       -- titre du document au moment de la signature
  signe_le            timestamptz not null default now(),
  signataire_nom      text not null check (char_length(signataire_nom) between 2 and 160),
  signataire_fonction text check (char_length(signataire_fonction) <= 160),
  email               text not null check (char_length(email) <= 320),    -- adresse du compte connecté qui a signé
  signature_chemin    text not null check (signature_chemin ~ '^exposants/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}\.png$'),
  empreinte           text not null check (empreinte ~ '^[0-9a-f]{64}$'),
  user_agent          text check (char_length(user_agent) <= 500),
  constraint signatures_version_fk foreign key (document_id, version)
    references public.documents_a_signer_versions (document_id, version) on delete restrict,
  constraint signatures_une_par_version unique (exposant_id, document_id, version)
);
create index signatures_document on public.signatures (document_id, version);
comment on table public.signatures is
  'Signatures électroniques simples des exposants. Inaltérables : aucune modification ; suppression par l''admin complet seulement.';

-- ===========================================================================
-- 2. Documents : normalisation, empreinte, versions
-- ===========================================================================
create or replace function prive.documents_a_signer_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := lower(btrim(coalesce(new.code, '')));
  new.titre := btrim(coalesce(new.titre, ''));
  -- Texte : fins de ligne unifiées, blancs retirés aux deux bouts (l'empreinte porte sur ce texte exact)
  new.contenu := nullif(regexp_replace(replace(coalesce(new.contenu, ''), E'\r\n', E'\n'), '^\s+|\s+$', '', 'g'), '');
  new.pdf_chemin := nullif(btrim(coalesce(new.pdf_chemin, '')), '');
  if new.pdf_chemin is null then
    new.pdf_empreinte := null;
  else
    new.pdf_empreinte := lower(btrim(coalesce(new.pdf_empreinte, '')));
    if new.pdf_empreinte !~ '^[0-9a-f]{64}$' then
      raise exception 'Empreinte du PDF manquante : envoyez de nouveau le fichier.' using errcode = '22023';
    end if;
    if new.pdf_chemin not like 'documents/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de ce document.' using errcode = '22023';
    end if;
  end if;
  new.empreinte := case
    when new.pdf_chemin is not null then new.pdf_empreinte
    when new.contenu is not null then encode(sha256(convert_to(new.contenu, 'UTF8')), 'hex')
  end;

  if tg_op = 'INSERT' then
    new.version := 1;
    new.publie_le := now();
    new.cree_le := now();
  else
    if new.id <> old.id then raise exception 'Un document ne change pas d''identifiant.'; end if;
    new.cree_le := old.cree_le;
    new.version := old.version;                       -- jamais fixée à la main
    new.publie_le := old.publie_le;
    if new.empreinte is distinct from old.empreinte then
      -- Texte changé : nouvelle version si l'actuelle a déjà été signée, sinon correction sur place
      if exists (select 1 from public.signatures s where s.document_id = old.id and s.version = old.version) then
        new.version := old.version + 1;
      end if;
      new.publie_le := now();
    end if;
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Recopie de la version en cours ; une version signée n'est jamais réécrite (son titre d'origine reste)
create or replace function prive.documents_a_signer_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.documents_a_signer_versions as v (document_id, version, titre, contenu, pdf_chemin, empreinte, publie_le, publie_par)
  values (new.id, new.version, new.titre, new.contenu, new.pdf_chemin, new.empreinte, coalesce(new.publie_le, now()), new.maj_par)
  on conflict (document_id, version) do update
    set titre = excluded.titre, contenu = excluded.contenu, pdf_chemin = excluded.pdf_chemin,
        empreinte = excluded.empreinte, publie_le = excluded.publie_le, publie_par = excluded.publie_par
    where not exists (select 1 from public.signatures s where s.document_id = v.document_id and s.version = v.version)
      and (v.titre, v.contenu, v.pdf_chemin, v.empreinte) is distinct from (excluded.titre, excluded.contenu, excluded.pdf_chemin, excluded.empreinte);
  return null;
end;
$$;

-- Une version signée ne change plus et ne se supprime plus
create or replace function prive.documents_a_signer_versions_garde()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.signatures s where s.document_id = old.document_id and s.version = old.version) then
    if tg_op = 'DELETE' then
      raise exception 'Ce document a été signé : il ne se supprime pas. Désactivez-le pour qu''il ne soit plus proposé.' using errcode = '42501';
    end if;
    raise exception 'Cette version a été signée : elle ne change plus.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Journal : quel document, quelle version, quels champs ; jamais le texte
create or replace function prive.documents_a_signer_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ligne  jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_champs jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb) into v_champs
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par') and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_champs = '[]'::jsonb then return null; end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, coalesce(public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'documents_a_signer',
          jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'code', v_ligne -> 'code',
                                               'version', v_ligne -> 'version', 'champs', v_champs)));
  return null;
end;
$$;

create trigger documents_a_signer_avant before insert or update on public.documents_a_signer
  for each row execute function prive.documents_a_signer_avant();
create trigger documents_a_signer_version after insert or update on public.documents_a_signer
  for each row execute function prive.documents_a_signer_version();
create trigger documents_a_signer_journal after insert or update or delete on public.documents_a_signer
  for each row execute function prive.documents_a_signer_journal();
create trigger documents_a_signer_versions_garde before update or delete on public.documents_a_signer_versions
  for each row execute function prive.documents_a_signer_versions_garde();

-- ===========================================================================
-- 3. Signatures inaltérables
-- ===========================================================================
create or replace function prive.signatures_inalterables()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Une signature est inaltérable : elle ne se modifie pas.' using errcode = '42501';
  end if;
  -- Suppression : l'admin complet seulement (y compris par la suppression d'un exposant, réservée à l'admin complet).
  -- Claude en SQL direct (sans rôle d'API) garde la main pour réparer.
  if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    if not public.est_admin_complet() then
      raise exception 'Une signature est inaltérable : seul un admin complet peut la retirer.' using errcode = '42501';
    end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (old.exposant_id, coalesce(public.email_connecte(), 'claude'), 'suppression', 'signatures',
          jsonb_build_object('id', old.id, 'document_id', old.document_id, 'version', old.version, 'signe_le', old.signe_le));
  return old;
end;
$$;

create trigger signatures_inalterables before update or delete on public.signatures
  for each row execute function prive.signatures_inalterables();

-- ===========================================================================
-- 4. Signer (exposant connecté)
-- ===========================================================================
create or replace function public.espace_signer(
  p_document_id      uuid,
  p_version          integer,
  p_empreinte        text,
  p_nom              text,
  p_fonction         text,
  p_signature_chemin text,
  p_accepte          boolean,
  p_user_agent       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exp   uuid := public.mon_exposant_id();
  v_doc   public.documents_a_signer%rowtype;
  v_nom   text := btrim(coalesce(p_nom, ''));
  v_fonct text := nullif(btrim(coalesce(p_fonction, '')), '');
  v_ua    text;
  v_sig   public.signatures%rowtype;
begin
  if v_exp is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_accepte is distinct from true then
    raise exception 'Cochez « J''ai lu et j''accepte » avant de signer.' using errcode = '22023';
  end if;
  -- Verrou partagé : le document ne change pas pendant la signature
  select * into v_doc from public.documents_a_signer d where d.id = p_document_id and d.actif for share;
  if not found then
    raise exception 'Ce document n''est plus à signer.' using errcode = '22023';
  end if;
  if p_version is distinct from v_doc.version or lower(coalesce(p_empreinte, '')) is distinct from v_doc.empreinte then
    raise exception 'Ce document vient d''être mis à jour : relisez la nouvelle version avant de signer.' using errcode = '22023';
  end if;
  if char_length(v_nom) not between 2 and 160 then
    raise exception 'Indiquez le prénom et le nom de la personne qui signe.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_fonct, '')) > 160 then
    raise exception 'La fonction dépasse 160 caractères.' using errcode = '22023';
  end if;
  if coalesce(p_signature_chemin, '') !~ ('^exposants/' || v_exp::text || '/[A-Za-z0-9._-]{1,160}\.png$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'signatures' and o.name = p_signature_chemin) then
    raise exception 'Signature introuvable : tracez-la de nouveau, puis signez.' using errcode = '22023';
  end if;
  if exists (select 1 from public.signatures s where s.exposant_id = v_exp and s.document_id = v_doc.id and s.version = v_doc.version) then
    raise exception 'Vous avez déjà signé cette version.' using errcode = '23505';
  end if;
  begin
    v_ua := nullif(current_setting('request.headers', true), '')::jsonb ->> 'user-agent';
  exception when others then
    v_ua := null;
  end;
  v_ua := left(coalesce(v_ua, nullif(btrim(coalesce(p_user_agent, '')), '')), 500);

  insert into public.signatures (exposant_id, document_id, version, titre, signataire_nom, signataire_fonction, email,
                                 signature_chemin, empreinte, user_agent)
  values (v_exp, v_doc.id, v_doc.version, v_doc.titre, v_nom, v_fonct, public.email_connecte(),
          p_signature_chemin, v_doc.empreinte, v_ua)
  returning * into v_sig;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_exp, 'exposant', 'signature', 'signatures',
          jsonb_build_object('document_id', v_doc.id, 'code', v_doc.code, 'version', v_doc.version));
  return to_jsonb(v_sig);
end;
$$;

-- ===========================================================================
-- 5. Qui voit et modifie quoi (RLS)
-- ===========================================================================
alter table public.documents_a_signer          enable row level security;
alter table public.documents_a_signer_versions enable row level security;
alter table public.signatures                  enable row level security;

-- Documents : l'équipe exposants les lit tous ; un exposant connecté, seulement les actifs
create policy documents_a_signer_lecture on public.documents_a_signer for select to authenticated
  using ((select public.est_admin()) or (actif and (select public.mon_exposant_id()) is not null));
create policy documents_a_signer_ajout on public.documents_a_signer for insert to authenticated
  with check ((select public.peut('exposants', 'ecriture')));
create policy documents_a_signer_modif on public.documents_a_signer for update to authenticated
  using ((select public.peut('exposants', 'ecriture'))) with check ((select public.peut('exposants', 'ecriture')));
create policy documents_a_signer_suppr on public.documents_a_signer for delete to authenticated
  using ((select public.peut('exposants', 'ecriture')));

-- Versions : l'équipe exposants ; l'exposant, les versions qu'il a signées (pour retrouver le texte signé)
create policy documents_a_signer_versions_lecture on public.documents_a_signer_versions for select to authenticated
  using ((select public.est_admin())
         or exists (select 1 from public.signatures s
                     where s.document_id = documents_a_signer_versions.document_id
                       and s.version = documents_a_signer_versions.version
                       and s.exposant_id = (select public.mon_exposant_id())));

-- Signatures : l'exposant voit les siennes, l'équipe exposants toutes ; aucune écriture directe ; suppression par l'admin complet
create policy signatures_lecture on public.signatures for select to authenticated
  using (exposant_id = (select public.mon_exposant_id()) or (select public.est_admin()));
create policy signatures_suppr on public.signatures for delete to authenticated
  using ((select public.est_admin_complet()));

-- ===========================================================================
-- 6. Fichiers : bucket privé « signatures »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', false, 10485760, array['application/pdf', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- PDF d'un document : lisible par l'exposant si le document est actif, ou si c'est une version qu'il a signée
create or replace function droits.signature_pdf_lisible(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mon_exposant_id() is not null
     and (exists (select 1 from public.documents_a_signer d where d.actif and d.pdf_chemin = p_chemin)
          or exists (select 1 from public.documents_a_signer_versions v
                       join public.signatures s on s.document_id = v.document_id and s.version = v.version
                      where v.pdf_chemin = p_chemin and s.exposant_id = public.mon_exposant_id()))
$$;

-- PDF supprimable : aucune version signée ne s'y rapporte
create or replace function droits.signature_pdf_supprimable(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.documents_a_signer_versions v
                       join public.signatures s on s.document_id = v.document_id and s.version = v.version
                      where v.pdf_chemin = p_chemin)
$$;

create policy "flore_signatures_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'signatures' and (
    (select public.est_admin())
    or ((storage.foldername(name))[1] = 'exposants' and (storage.foldername(name))[2] = (select public.mon_exposant_id())::text)
    or ((storage.foldername(name))[1] = 'documents' and droits.signature_pdf_lisible(name))));
create policy "flore_signatures_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'signatures' and (
    ((storage.foldername(name))[1] = 'exposants' and (storage.foldername(name))[2] = (select public.mon_exposant_id())::text
      and array_length(storage.foldername(name), 1) = 2 and name ~ '\.png$')
    or ((storage.foldername(name))[1] = 'documents' and name ~ '\.pdf$' and (select public.peut('exposants', 'ecriture')))));
-- Aucune mise à jour : un fichier déposé n'est jamais remplacé
create policy "flore_signatures_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'signatures' and (
    ((storage.foldername(name))[1] = 'documents' and (select public.peut('exposants', 'ecriture')) and droits.signature_pdf_supprimable(name))
    or ((storage.foldername(name))[1] = 'exposants' and (select public.est_admin_complet()))));

-- ===========================================================================
-- 7. Deux documents vides et inactifs, à rédiger puis activer dans le Dashboard (Réglages)
-- ===========================================================================
insert into public.documents_a_signer (code, titre, obligatoire, actif, ordre) values
  ('cgv', 'Conditions générales de vente exposants', true, false, 1),
  ('charte_alimentaire', 'Charte alimentaire FLORE', true, false, 2)
on conflict (code) do nothing;

-- ===========================================================================
-- 8. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function prive.documents_a_signer_avant(), prive.documents_a_signer_version(),
  prive.documents_a_signer_versions_garde(), prive.documents_a_signer_journal(), prive.signatures_inalterables()
  from public, anon, authenticated;
revoke execute on function public.espace_signer(uuid, integer, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.espace_signer(uuid, integer, text, text, text, text, boolean, text) to authenticated;
revoke execute on function droits.signature_pdf_lisible(text), droits.signature_pdf_supprimable(text) from public, anon;
grant execute on function droits.signature_pdf_lisible(text), droits.signature_pdf_supprimable(text) to authenticated;

grant select, insert, update, delete on public.documents_a_signer to authenticated;
grant select on public.documents_a_signer_versions to authenticated;
grant select, delete on public.signatures to authenticated;
grant all on public.documents_a_signer, public.documents_a_signer_versions, public.signatures to service_role;

-- ======================================================================
-- 20261211000500_ndf_verrou.sql
-- ======================================================================
-- FLORE 2027 · QG · 16 · Compta : verrou des notes de frais
-- Complète 20261210213000_qg_notes_de_frais (déjà appliquée : ce fichier ne la modifie pas, il remplace ses règles).
-- Décision de Morgan (10/12/2026) : une note validée, payée, exportée vers Pennylane ou archivée ne se supprime jamais,
-- même par un admin complet ou la clé secrète ; on peut toujours y joindre des justificatifs.
--
--   Supprimer               seulement une note au brouillon (trigger notes_de_frais_suppression, message clair).
--                           Une note validée pas encore payée se corrige : retour en brouillon, puis suppression.
--   Note verrouillée        payée, archivée ou exportée vers Pennylane : elle ne repasse plus en brouillon ni à une étape
--                           précédente (archivée vers payée reste possible), l'export reste noté, son contenu, ses dates
--                           de signature et de paiement ne changent plus, pour personne (note importée : son contenu reste
--                           corrigeable, comme avant).
--   Export Pennylane        seulement une note signée (signée, validée, payée ou archivée).
--   Justificatifs           une fois la note signée, seulement des ajouts à la fin de la liste : J1, J2… déjà joints ne
--                           se retirent, ne se remplacent ni ne changent de place. Les montants et signatures restent figés.
--   Fichiers (bucket compta) le fichier d'un justificatif d'une note signée ne se supprime ni ne se remplace ; le PDF et
--                           les signatures d'une note verrouillée ne se suppriment pas.
-- Droits inchangés : rubrique compta, anon : rien.

-- ===========================================================================
-- 1. Contrôles avant écriture (remplace droits.ndf_avant)
-- ===========================================================================
create or replace function droits.ndf_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_j       jsonb;
  v_i       int := 0;
  v_admin   boolean := current_user <> 'authenticated' or public.est_admin_complet();
  v_ordre   text[] := array['brouillon', 'a_signer', 'signee', 'validee', 'payee', 'archivee'];
  v_verrou  boolean;
begin
  if tg_table_name = 'notes_de_frais' then
    new.numero := upper(btrim(new.numero));
    new.reference_virement := nullif(btrim(new.reference_virement), '');

    -- Justificatifs : J1, J2… dans l'ordre, rangés sous le dossier de la note
    for v_j in select value from jsonb_array_elements(new.justificatifs) loop
      v_i := v_i + 1;
      if jsonb_typeof(v_j) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_j) k where k not in ('code', 'titre', 'chemin', 'type_mime'))
         or coalesce(v_j ->> 'code', '') <> 'J' || v_i
         or char_length(coalesce(v_j ->> 'titre', '')) > 200
         or coalesce(v_j ->> 'chemin', '') not like 'ndf/' || new.id::text || '/%'
         or coalesce(v_j ->> 'chemin', '') !~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'
         or coalesce(v_j ->> 'type_mime', '') not in ('application/pdf', 'image/jpeg', 'image/png') then
        raise exception 'Justificatif % : code J1, J2… dans l''ordre, fichier PDF, JPEG ou PNG de cette note.', v_i using errcode = '22023';
      end if;
    end loop;
    if new.pdf_chemin is not null and new.pdf_chemin not like 'ndf/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de cette note.' using errcode = '22023';
    end if;

    if tg_op = 'UPDATE' then
      if new.id <> old.id then raise exception 'Une note ne change pas d''identifiant.'; end if;
      new.cree_le := old.cree_le;
      if new.origine <> old.origine and old.statut <> 'brouillon' then
        raise exception 'Une note signée garde son origine (créée ici ou importée).' using errcode = '42501';
      end if;
      -- Payée, archivée ou exportée vers Pennylane : verrouillée pour tout le monde, admin et clé secrète compris
      v_verrou := old.statut in ('payee', 'archivee') or old.pennylane_exporte_le is not null;

      if old.pennylane_exporte_le is not null and new.pennylane_exporte_le is null then
        raise exception 'Note exportée vers Pennylane : l''export reste noté.' using errcode = '42501';
      end if;

      if v_verrou and new.statut is distinct from old.statut then
        if new.statut = 'brouillon' then
          raise exception 'Une note payée ou exportée vers Pennylane ne repasse plus en brouillon.' using errcode = '42501';
        end if;
        if array_position(v_ordre, new.statut) < array_position(v_ordre, old.statut)
           and not (old.statut = 'archivee' and new.statut = 'payee') then
          raise exception 'Une note payée ou exportée vers Pennylane ne revient pas à une étape précédente.' using errcode = '42501';
        end if;
      end if;

      if v_verrou and old.origine = 'creee'
         and ((new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
               new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
               new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.signe_le, new.valide_le)
              is distinct from
              (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
               old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
               old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.signe_le, old.valide_le)
           or (old.statut in ('payee', 'archivee')
               and (new.paye_le, new.reference_virement) is distinct from (old.paye_le, old.reference_virement))
           or (old.pdf_chemin is not null and new.pdf_chemin is distinct from old.pdf_chemin)) then
        raise exception 'Note payée ou exportée vers Pennylane : son contenu, ses signatures et son paiement ne changent plus. Seuls des justificatifs s''ajoutent.' using errcode = '42501';
      end if;

      -- Justificatifs d'une note signée : seulement des ajouts, à la fin
      if old.statut not in ('brouillon', 'a_signer') and new.statut <> 'brouillon'
         and (jsonb_array_length(new.justificatifs) < jsonb_array_length(old.justificatifs)
              or exists (select 1 from jsonb_array_elements(old.justificatifs) with ordinality as a(valeur, rang)
                          where new.justificatifs -> (a.rang::int - 1) is distinct from a.valeur)) then
        raise exception 'Note signée : un justificatif s''ajoute, il ne se retire pas et ne change pas de place.' using errcode = '42501';
      end if;

      -- Retour en brouillon (note validée pas encore payée ni exportée) : les dates d'étape sont effacées
      if new.statut = 'brouillon' and old.statut <> 'brouillon' then
        new.signe_le := null; new.valide_le := null; new.paye_le := null;
      -- Contenu figé après la signature (note créée ici) : il faut la rouvrir en brouillon
      elsif not v_verrou and old.statut in ('signee', 'validee') and old.origine = 'creee' and not v_admin
            and (new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
                 new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
                 new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.origine)
                is distinct from
                (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
                 old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
                 old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.origine) then
        raise exception 'Note signée : son contenu ne change plus. Repassez-la en brouillon pour la corriger.' using errcode = '42501';
      end if;
    else
      new.cree_le := now();
    end if;

    -- Export Pennylane : seulement une note signée
    if new.pennylane_exporte_le is not null and new.statut in ('brouillon', 'a_signer') then
      raise exception 'Seule une note signée et validée s''exporte vers Pennylane.' using errcode = '22023';
    end if;

    -- Dates d'étape posées si elles manquent
    if new.statut in ('signee', 'validee', 'payee', 'archivee') then new.signe_le := coalesce(new.signe_le, current_date); end if;
    if new.statut in ('validee', 'payee', 'archivee') then new.valide_le := coalesce(new.valide_le, current_date); end if;
    if new.statut = 'payee' then new.paye_le := coalesce(new.paye_le, current_date); end if;
  end if;

  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- ===========================================================================
-- 2. Suppression : une note au brouillon seulement, pour tout le monde
-- ===========================================================================
create or replace function droits.ndf_avant_suppression()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.statut <> 'brouillon' or old.pennylane_exporte_le is not null then
    raise exception 'Note % : seule une note au brouillon se supprime. Une note validée se corrige en la repassant en brouillon ; une note payée ou exportée vers Pennylane reste au registre.', old.numero
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger notes_de_frais_suppression before delete on public.notes_de_frais
  for each row execute function droits.ndf_avant_suppression();

-- La règle ne filtre plus par étape (le trigger refuse avec un message) ; plus de passe-droit pour l'admin complet
drop policy if exists notes_de_frais_suppr on public.notes_de_frais;
create policy notes_de_frais_suppr on public.notes_de_frais for delete to authenticated
  using ((select public.peut('compta', 'ecriture')));

-- ===========================================================================
-- 3. Fichiers : justificatifs d'une note signée, PDF et signatures d'une note verrouillée
-- ===========================================================================
-- Vrai si l'objet ndf/<id>/<fichier> du bucket compta est figé :
--   un justificatif (dans la liste) d'une note signée : ni supprimé ni remplacé ;
--   p_suppression : en plus, le PDF et les signatures d'une note payée, archivée ou exportée ne se suppriment pas.
create or replace function droits.ndf_fichier_fige(p_nom text, p_suppression boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes_de_frais n
     where split_part(p_nom, '/', 1) = 'ndf' and n.id::text = split_part(p_nom, '/', 2)
       and ((n.statut not in ('brouillon', 'a_signer')
             and exists (select 1 from jsonb_array_elements(n.justificatifs) j where j ->> 'chemin' = p_nom))
         or (p_suppression and (n.statut in ('payee', 'archivee') or n.pennylane_exporte_le is not null)
             and (p_nom = n.pdf_chemin or p_nom ~ '/signature-(demandeur|validation)\.png$'))))
$$;

drop policy if exists "flore_compta_modif" on storage.objects;
create policy "flore_compta_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, false))
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, false));
drop policy if exists "flore_compta_suppr" on storage.objects;
create policy "flore_compta_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, true));

-- ===========================================================================
-- 4. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function droits.ndf_avant(), droits.ndf_avant_suppression(), droits.ndf_fichier_fige(text, boolean) from public, anon;
grant execute on function droits.ndf_fichier_fige(text, boolean) to authenticated;

-- ======================================================================
-- 20261211001000_bp_lecture_artistes_couts.sql
-- ======================================================================
-- FLORE 2027 · QG · BP 2027 : la compta lit le nom et le statut des artistes, sans ouvrir la table artistes
--
-- Le BP 2027 (outil de la rubrique compta) montre, sous l'enveloppe Artistes du budget, le détail de l'onglet Artistes :
-- les coûts comptés de chaque artiste (artistes_couts), regroupés par artiste avec son nom et son statut.
-- artistes_couts est déjà lisible par la compta (règle artistes_couts_lecture : artistes_contrats ou compta, lecture).
-- La table artistes reste fermée à la compta : ses notes et données libres (échéances de paiement, éléments de contrat)
-- ne lui sont pas ouvertes. La compta passe par public.bp_artistes(), qui ne renvoie que id, slug, nom et statut.
--
--   - avec la rubrique compta (lecture ou écriture) : tous les artistes, ces quatre colonnes seulement ;
--   - sans la rubrique compta : aucune ligne (même avec la rubrique artistes, qui lit déjà la table elle-même) ;
--   - anon : aucun droit d'exécution ;
--   - aucune règle ni aucun droit changé sur les tables artistes et artistes_couts.

create or replace function public.bp_artistes()
returns table (id uuid, slug text, nom text, statut text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut
    from public.artistes a
   where droits.peut('compta', 'lecture')
   order by a.ordre, a.nom
$$;

revoke execute on function public.bp_artistes() from public, anon;
grant execute on function public.bp_artistes() to authenticated;

-- ======================================================================
-- 20261211003000_exposants_echanges.sql
-- ======================================================================
-- FLORE 2027 · Exposants · Fil « Échanges », questions par champ, avis e-mail, BP L10 (décisions de Morgan du 10/12/2026)
--
-- 1. echanges : appel, rendez-vous, SMS ou e-mail noté par l'équipe (jamais visible par l'exposant).
-- 2. relances.champ : une demande de complément peut viser un champ précis (« Poser une question ») ;
--    l'auteur d'une relance peut l'annuler dans l'heure (« Relance notée · Annuler »).
--    prive.fiche_json renvoie le champ à l'espace exposant, qui affiche la question à côté du champ.
-- 3. Avis e-mail « comme les banques » : parametres.notifications_actives (faux par défaut : aucun envoi avant le
--    feu vert de Morgan) ; une file notifications remplie par la base quand FLORE écrit à l'exposant (réponse à son
--    message, demande de complément, message en haut de son espace). L'e-mail ne contient jamais le message :
--    seulement « Vous avez un nouveau message dans votre espace exposant ». Envoi par l'Edge Function
--    notifier-exposants (SMTP Infomaniak), qui lit la file par notifications_a_envoyer() et la marque par
--    notifications_marquer() : deux fonctions réservées à service_role.
-- 4. BP 2027 : la colonne deja de la ligne L10 (emplacements) = nombre de places payées × prix de l'emplacement,
--    recalculée par la base à chaque changement de paiement ou de prix.
-- anon : aucun droit.

-- ===========================================================================
-- 1. Échanges notés par l'équipe
-- ===========================================================================
create table public.echanges (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  type         text not null default 'appel' check (type in ('appel', 'rendez_vous', 'sms', 'email', 'autre')),
  le           timestamptz not null default now(),
  texte        text check (char_length(texte) <= 1000),
  par          text,
  cree_le      timestamptz not null default now()
);
create index echanges_exposant_idx on public.echanges (exposant_id, le desc);

create or replace function prive.echanges_auteur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.le > now() + interval '1 day' then
    raise exception 'La date de l''échange ne peut pas être dans le futur.';
  end if;
  new.par := coalesce(public.email_connecte(), 'claude');
  new.cree_le := now();
  new.texte := nullif(btrim(coalesce(new.texte, '')), '');
  return new;
end;
$$;
revoke execute on function prive.echanges_auteur() from public, anon, authenticated;
create trigger echanges_auteur before insert on public.echanges for each row execute function prive.echanges_auteur();
create trigger echanges_journal after insert or delete on public.echanges for each row execute function public.journaliser();

alter table public.echanges enable row level security;
-- Lecture : toute l'équipe exposants ; ajout : l'équipe qui peut modifier cet exposant ;
-- suppression : son auteur (s'il peut toujours modifier l'exposant) ou l'admin complet. Jamais de modification.
create policy echanges_lecture on public.echanges for select to authenticated using (public.est_admin());
create policy echanges_ajout on public.echanges for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy echanges_suppr on public.echanges for delete to authenticated
  using (public.est_admin_complet() or (public.peut_modifier_exposant(exposant_id) and par = public.email_connecte()));
grant select, insert, delete on public.echanges to authenticated;
grant all on public.echanges to service_role;

-- ===========================================================================
-- 2. Relances : question sur un champ précis, annulation par l'auteur dans l'heure
-- ===========================================================================
alter table public.relances
  add column champ text check (champ ~ '^[a-z0-9_:.-]{1,80}$');
alter table public.relances
  add constraint relances_champ_avec_message check (champ is null or message is not null);

create policy relances_annuler_auteur on public.relances for delete to authenticated
  using (public.peut_modifier_exposant(exposant_id) and par = public.email_connecte() and le > now() - interval '1 hour');

-- La fiche de l'espace : identique à dossier_sans_envoi, plus le champ visé par chaque demande de FLORE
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
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'section', r.section, 'champ', r.champ, 'message', r.message, 'le', r.le)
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
-- 3. Avis e-mail : interrupteur, file d'attente, fonctions de l'Edge Function
-- ===========================================================================
alter table public.parametres
  add column notifications_actives boolean not null default false;

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  motif        text not null check (motif in ('reponse', 'demande_flore', 'message_flore')),
  cree_le      timestamptz not null default now(),
  envoye_le    timestamptz,
  tentatives   int not null default 0,
  erreur       text check (char_length(erreur) <= 500)
);
create index notifications_attente_idx on public.notifications (exposant_id) where envoye_le is null;

alter table public.notifications enable row level security;
-- L'équipe voit la file (état des avis) ; personne n'y écrit depuis l'API : seuls la base et service_role
create policy notifications_lecture on public.notifications for select to authenticated using (public.est_admin());
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- Met un avis en file, seulement si les avis sont actifs, et un seul avis en attente par exposant
create or replace function prive.notifier(p_exposant_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select p.notifications_actives from public.parametres p where p.id), false) then
    return;
  end if;
  if exists (select 1 from public.notifications n where n.exposant_id = p_exposant_id and n.envoye_le is null) then
    return;
  end if;
  insert into public.notifications (exposant_id, motif) values (p_exposant_id, p_motif);
end;
$$;
revoke execute on function prive.notifier(uuid, text) from public, anon, authenticated;

create or replace function prive.notifier_reponse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.reponse, '')), '') is not null and new.reponse is distinct from old.reponse then
    perform prive.notifier(new.exposant_id, 'reponse');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_demande_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.message is not null then
    perform prive.notifier(new.exposant_id, 'demande_flore');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_message_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.message_flore, '')), '') is not null and new.message_flore is distinct from old.message_flore then
    perform prive.notifier(new.id, 'message_flore');
  end if;
  return null;
end;
$$;
revoke execute on function prive.notifier_reponse(), prive.notifier_demande_flore(), prive.notifier_message_flore() from public, anon, authenticated;
create trigger demandes_notifier after update of reponse on public.demandes for each row execute function prive.notifier_reponse();
create trigger relances_notifier after insert on public.relances for each row execute function prive.notifier_demande_flore();
create trigger exposants_notifier after update of message_flore on public.exposants for each row execute function prive.notifier_message_flore();

-- Pour l'Edge Function (service_role seulement) : un avis par exposant à l'accès ouvert, pas plus d'un toutes les 30 minutes.
-- Rien n'est renvoyé tant que les avis sont désactivés.
create or replace function public.notifications_a_envoyer()
returns table (exposant_id uuid, emails text[], ids uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select n.exposant_id, e.emails_acces, array_agg(n.id order by n.cree_le)
    from public.notifications n
    join public.exposants e on e.id = n.exposant_id
   where n.envoye_le is null
     and n.tentatives < 5
     and e.acces_ouvert
     and coalesce(array_length(e.emails_acces, 1), 0) > 0
     and coalesce((select p.notifications_actives from public.parametres p where p.id), false)
     and not exists (select 1 from public.notifications x
                      where x.exposant_id = n.exposant_id and x.envoye_le > now() - interval '30 minutes')
   group by n.exposant_id, e.emails_acces
   limit 50
$$;

create or replace function public.notifications_marquer(p_ids uuid[], p_erreur text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_erreur is null then
    update public.notifications set envoye_le = now(), erreur = null where id = any (p_ids);
  else
    update public.notifications set tentatives = tentatives + 1, erreur = left(p_erreur, 500) where id = any (p_ids);
  end if;
end;
$$;
revoke execute on function public.notifications_a_envoyer(), public.notifications_marquer(uuid[], text) from public, anon, authenticated;
grant execute on function public.notifications_a_envoyer(), public.notifications_marquer(uuid[], text) to service_role;

-- ===========================================================================
-- 4. BP 2027 : L10 « déjà » = places payées × prix de l'emplacement
-- ===========================================================================
create or replace function prive.bp_emplacements_payes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v numeric := (select count(*) from public.exposants e where e.facture_ticket = 'payee')
             * coalesce((select p.prix_ticket_ht from public.parametres p where p.id), 99);
begin
  update public.budget_lignes set deja = v where code = 'L10' and deja is distinct from v;
  return null;
end;
$$;
revoke execute on function prive.bp_emplacements_payes() from public, anon, authenticated;
create trigger exposants_bp_l10 after insert or delete or update of facture_ticket on public.exposants
  for each statement execute function prive.bp_emplacements_payes();
create trigger parametres_bp_l10 after update of prix_ticket_ht on public.parametres
  for each statement execute function prive.bp_emplacements_payes();

-- Mise à jour immédiate de L10 (sans effet si la ligne n'existe pas)
update public.budget_lignes
   set deja = (select count(*) from public.exposants e where e.facture_ticket = 'payee')
            * coalesce((select p.prix_ticket_ht from public.parametres p where p.id), 99)
 where code = 'L10';

-- ======================================================================
-- 20261211004000_invitations_accreditations.sql
-- ======================================================================
-- FLORE 2027 · QG · 18 · Invitations (3 types) et accréditations zonées
-- Onglet Invitations de admin.flore-festival.fr (assets/invitations.js et assets/accueil.js du dépôt flore-admin).
-- Décision de Morgan du 10/12/2026 : « 3 invitations + accréditations zonées ».
--
--   invites (modifiée)            trois types : grand_public, partenaire, media. Une invitation « partenaire » est
--                                  rattachée à son partenaire et compte dans son quota. Pointage du jour J dans la
--                                  table (arrives, arrivees, present_le) : le mode accueil n'écrit plus dans outils_docs.
--   partenaires.invitations_quota  le nombre de places d'invitation prévu au contrat (vide : à renseigner).
--   invitations_partenaires()      pour l'onglet Invitations : nom, palier, quota, places utilisées de chaque partenaire,
--                                  sans aucun montant (la rubrique invitations ne lit pas la table partenaires).
--   accreditations                 une ligne par personne accréditée : artiste, bénévole, équipe ou prestataire, exposant.
--                                  Chacune donne accès à des zones (table zones, dessinées dans ImplantCAD).
--                                  Les accréditations viennent des onglets Artistes (l'artiste et ses accompagnants
--                                  nommés), Équipes (profils) et Exposants (personnes déclarées des structures dont
--                                  l'emplacement est payé) : aucune double saisie, elles suivent leur source
--                                  automatiquement. Les autres (prestataires…) s'ajoutent à la main (source « manuel »).
--   accreditations_regles          les zones par défaut : par type, par équipe, par statut, par zone d'accompagnant.
--   accreditations_synchroniser()  remet tout à jour depuis les sources (bouton de l'onglet, script de reprise).
--
-- Droits : rubrique invitations (lecture : voir ; écriture : ajouter, pointer, changer les zones). anon : rien.
-- Aucun montant dans ces tables ni dans ces fonctions : une personne qui a la rubrique invitations sans la compta
-- ne voit aucun montant. Aucune donnée réelle ici (dépôt public) ; la reprise se fait par script local, hors dépôt.

-- ===========================================================================
-- 1. Invitations : trois types, pointage dans la table
-- ===========================================================================
alter table public.invites drop constraint if exists invites_type_check;

-- Anciennes valeurs (« Invitation », « Accréditation » de l'outil d'origine) ramenées aux trois types
update public.invites set type = case
    when partenaire_id is not null then 'partenaire'
    when lower(btrim(type)) ~ '^(accr|m[eé]dia|presse)' then 'media'
    else 'grand_public' end
 where type is distinct from 'grand_public' and type is distinct from 'partenaire' and type is distinct from 'media'
    or (partenaire_id is not null and type <> 'partenaire');

alter table public.invites alter column type set default 'grand_public';
alter table public.invites
  add constraint invites_type_check check (type in ('grand_public', 'partenaire', 'media')),
  add constraint invites_type_partenaire check ((type = 'partenaire') = (partenaire_id is not null)),
  add column arrives    int not null default 0 check (arrives between 0 and 500),           -- personnes arrivées
  add column arrivees   jsonb not null default '[]'::jsonb                                  -- historique court [{ n, le }]
             check (jsonb_typeof(arrivees) = 'array' and jsonb_array_length(arrivees) <= 30),
  add column present_le timestamptz;                                                       -- première arrivée
create index if not exists invites_partenaire on public.invites (partenaire_id);

-- Le quota du contrat : nombre de places d'invitation du partenaire (vide : pas encore renseigné, pas de limite)
alter table public.partenaires
  add column invitations_quota int check (invitations_quota between 0 and 500);

-- Contrôle d'une invitation : type, rattachement au partenaire, quota, pointage cohérent
create or replace function droits.invites_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t      text := lower(btrim(coalesce(new.type, '')));
  v_quota  int;
  v_autres int;
begin
  if v_t not in ('grand_public', 'partenaire', 'media') then
    -- Valeur d'un ancien écran : le lien au partenaire fait foi
    new.type := case when new.partenaire_id is not null then 'partenaire'
                     when v_t ~ '^(accr|m[eé]dia|presse)' then 'media'
                     else 'grand_public' end;
  else
    new.type := v_t;
  end if;
  if new.type = 'partenaire' and new.partenaire_id is null then
    -- Partenaire supprimé (lien remis à vide par la base) : l'invitation reste, en grand public
    if tg_op = 'UPDATE' and old.partenaire_id is not null then
      new.type := 'grand_public';
    else
      raise exception 'Choisissez le partenaire de cette invitation.' using errcode = '23514';
    end if;
  end if;
  if new.type <> 'partenaire' then new.partenaire_id := null; end if;

  new.nom := btrim(new.nom);
  new.structure := nullif(btrim(new.structure), '');
  new.arrives := least(greatest(coalesce(new.arrives, 0), 0), greatest(new.places, 0));
  if new.arrives = 0 then new.present_le := null; new.arrivees := '[]'::jsonb; end if;

  -- Quota du contrat : contrôlé quand des places s'ajoutent à un partenaire (jamais quand on en retire)
  if new.type = 'partenaire'
     and (tg_op = 'INSERT' or new.partenaire_id is distinct from old.partenaire_id or new.places > old.places
          or old.type <> 'partenaire') then
    select p.invitations_quota into v_quota from public.partenaires p where p.id = new.partenaire_id for update;
    if v_quota is not null then
      select coalesce(sum(i.places), 0) into v_autres
        from public.invites i where i.partenaire_id = new.partenaire_id and i.id <> new.id;
      if v_autres + new.places > v_quota then
        raise exception 'Quota atteint pour ce partenaire : % places sur % déjà utilisées.', v_autres, v_quota
          using errcode = '23514', hint = 'Le quota vient du contrat du partenaire.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger invites_controler before insert or update on public.invites
  for each row execute function droits.invites_controler();

-- Les partenaires vus depuis l'onglet Invitations : quota et places, sans montant
create or replace function droits.invitations_partenaires()
returns table (id uuid, slug text, nom text, palier text, statut text, quota int, places int, confirmees int, arrives int)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.nom, p.palier, p.statut, p.invitations_quota,
         coalesce(sum(i.places), 0)::int,
         coalesce(sum(i.places) filter (where i.confirme), 0)::int,
         coalesce(sum(i.arrives), 0)::int
    from public.partenaires p
    left join public.invites i on i.partenaire_id = p.id
   where (droits.peut('invitations', 'lecture') or droits.peut('partenaires', 'lecture'))
     and (p.statut = 'signe' or p.invitations_quota is not null or i.id is not null)
   group by p.id
   order by p.ordre, p.nom
$$;

create or replace function public.invitations_partenaires()
returns table (id uuid, slug text, nom text, palier text, statut text, quota int, places int, confirmees int, arrives int)
language sql
stable
set search_path = ''
as $$
  select x.id, x.slug, x.nom, x.palier, x.statut, x.quota, x.places, x.confirmees, x.arrives
    from droits.invitations_partenaires() as x
$$;

-- ===========================================================================
-- 2. Accréditations et zones par défaut
-- ===========================================================================
create table public.accreditations_regles (
  cle      text primary key check (cle ~ '^(type|equipe|statut|accompagnant):[^:]{1,60}$'),
  libelle  text check (char_length(libelle) <= 120),
  zones    text[] not null default '{}' check (cardinality(zones) <= 20),
  ordre    int not null default 100,
  cree_le  timestamptz not null default now(),
  maj_le   timestamptz not null default now(),
  maj_par  text
);

-- Zones par défaut (décision du 10/12/2026) ; les zones d'une personne = réunion des règles qui la concernent.
--   type:<type>             artiste : public, backstage, scène ; bénévole : public ; équipe : public ; exposant : public, montage
--   accompagnant:<zone>     zone choisie pour un accompagnant dans l'onglet Artistes (loges, backstage, scene)
--   equipe:<équipe>         s'ajoute pour les membres de l'équipe et pour les bénévoles postés dans cette équipe
--   statut:<statut>         s'ajoute selon le statut du profil (Équipes)
insert into public.accreditations_regles (cle, libelle, zones, ordre) values
  ('type:artiste',           'Artiste',                                 '{public,backstage,scene}', 10),
  ('accompagnant:loges',     'Accompagnant d''artiste, zone Loges',      '{public,backstage}', 11),
  ('accompagnant:backstage', 'Accompagnant d''artiste, zone Backstage',  '{public,backstage}', 12),
  ('accompagnant:scene',     'Accompagnant d''artiste, zone Scène',      '{public,backstage,scene}', 13),
  ('type:benevole',          'Bénévole',                                '{public}', 20),
  ('type:equipe',            'Équipe ou prestataire',                   '{public}', 30),
  ('statut:Bureau',          'Statut Bureau',                           '{public,backstage,scene,montage}', 31),
  ('equipe:regie',           'Équipe Régie',                            '{backstage,scene,montage}', 40),
  ('equipe:scene',           'Équipe Scène',                            '{backstage,scene}', 41),
  ('equipe:catering',        'Équipe Catering',                         '{backstage}', 42),
  ('equipe:logistique',      'Équipe Logistique',                       '{backstage,scene,montage}', 43),
  ('equipe:exposants',       'Équipe Exposants',                        '{montage}', 44),
  ('type:exposant',          'Exposant',                                '{public,montage}', 50);

create table public.accreditations (
  id              uuid primary key default gen_random_uuid(),
  type            text not null check (type in ('artiste', 'benevole', 'equipe', 'exposant')),   -- equipe = équipe ou prestataire
  nom             text not null check (char_length(btrim(nom)) between 1 and 160),
  structure       text check (char_length(structure) <= 200),          -- artiste accompagné, équipe, structure exposante, société
  role            text check (char_length(role) <= 120),               -- rôle, statut ou stand
  zones           text[] not null default '{}' check (cardinality(zones) <= 20),
  zones_manuelles boolean not null default false,                      -- zones choisies à la main : la source ne les change plus
  source          text not null default 'manuel' check (source in ('manuel', 'artistes', 'equipes', 'exposants')),
  source_id       text check (char_length(source_id) <= 120),          -- artiste, profil (Équipes) ou exposant d'origine
  source_cle      text check (char_length(source_cle) <= 220),         -- la personne dans sa source
  retiree_le      timestamptz,                                         -- plus dans sa source mais déjà pointée : gardée
  arrive_le       timestamptz,                                         -- pointage du jour J
  arrive_par      text,
  note            text check (char_length(note) <= 1000),
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now(),
  maj_par         text,
  check ((source = 'manuel') = (source_id is null)),
  check ((source = 'manuel') = (source_cle is null))
);
create unique index accreditations_source on public.accreditations (source, source_id, source_cle) where source <> 'manuel';
create index accreditations_type on public.accreditations (type);

-- Zones connues, dans l'ordre du plan (codes inconnus écartés)
create or replace function droits.zones_normaliser(p text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(z.code order by z.ordre, z.code), '{}')
    from public.zones z
   where z.code = any (coalesce(p, '{}'))
$$;

-- Zones par défaut d'une personne : réunion des règles qui la concernent
create or replace function droits.accreditations_zones(p_cles text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select droits.zones_normaliser(array(select distinct unnest(r.zones) from public.accreditations_regles r where r.cle = any (p_cles)))
$$;

-- Ce que les sources demandent : une ligne par personne à accréditer
create or replace function droits.accreditations_voulues(p_source text)
returns table (source text, source_id text, source_cle text, type text, nom text, structure text, role text, zones text[])
language sql
stable
security definer
set search_path = ''
as $$
  -- Artistes confirmés : l'artiste, puis chaque accompagnant nommé (onglet Artistes, logistique)
  select 'artistes', a.id::text, 'artiste', 'artiste', left(btrim(a.nom), 160), null::text, 'Artiste',
         droits.accreditations_zones(array['type:artiste'])
    from public.artistes a
   where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
  union all
  select distinct on (x.artiste_id, x.cle) 'artistes', x.artiste_id::text, x.cle, 'artiste', x.nom, x.artiste, x.role,
         droits.accreditations_zones(array['accompagnant:' || x.zone])
    from (select a.id artiste_id, left(btrim(a.nom), 200) artiste,
                 'accompagnant:' || left(lower(btrim(p.v ->> 'nom')), 160) cle,
                 left(btrim(p.v ->> 'nom'), 160) nom,
                 left(nullif(btrim(p.v ->> 'role'), ''), 120) role,
                 case when p.v ->> 'zone' in ('loges', 'backstage', 'scene') then p.v ->> 'zone' else 'loges' end zone
            from public.artistes a
            join public.artistes_logistique l on l.artiste_id = a.id
           cross join lateral jsonb_array_elements(l.accompagnants_liste) as p(v)
           where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
             and jsonb_typeof(p.v) = 'object' and nullif(btrim(p.v ->> 'nom'), '') is not null) x
  union all
  -- Équipes : chaque profil (bénévole, ou équipe et prestataires), zones selon son statut, son équipe et ses postes
  select 'equipes', pr.doc_id, 'profil', pr.type, pr.nom, left(e.donnees ->> 'nom', 200), pr.statut,
         droits.accreditations_zones(array['type:' || pr.type, 'statut:' || coalesce(pr.statut, ''), 'equipe:' || coalesce(pr.equipe, '')]
           || array(select 'equipe:' || (po.donnees ->> 'equipeId')
                      from public.outils_docs po
                     where po.outil = 'equipes' and po.chemin = 'postes'
                       and jsonb_typeof(po.donnees -> 'profilIds') = 'array'
                       and po.donnees -> 'profilIds' ? pr.doc_id))
    from (select d.doc_id,
                 case when btrim(d.donnees ->> 'statut') ilike 'b_n_vole' then 'benevole' else 'equipe' end type,
                 left(btrim(concat_ws(' ', nullif(btrim(d.donnees ->> 'prenom'), ''), nullif(btrim(d.donnees ->> 'nom'), ''))), 160) nom,
                 left(nullif(btrim(d.donnees ->> 'statut'), ''), 120) statut,
                 nullif(d.donnees ->> 'equipeId', '') equipe
            from public.outils_docs d
           where p_source = 'equipes' and d.outil = 'equipes' and d.chemin = 'profils') pr
    left join public.outils_docs e on e.outil = 'equipes' and e.chemin = 'equipes' and e.doc_id = pr.equipe
   where pr.nom <> ''
  union all
  -- Exposants dont l'emplacement est payé (place confirmée) : une accréditation par personne déclarée sur le stand
  select distinct on (x.exposant_id, x.cle) 'exposants', x.exposant_id::text, x.cle, 'exposant', x.nom, x.structure, x.role,
         droits.accreditations_zones(array['type:exposant'])
    from (select e.id exposant_id,
                 'personne:' || left(lower(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), '')))), 160) cle,
                 left(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), ''))), 160) nom,
                 left(coalesce(nullif(btrim(e.nom_affiche), ''), nullif(btrim(e.raison_sociale), ''), e.slug), 200) structure,
                 case when nullif(btrim(e.numero_emplacement), '') is not null then left('Stand ' || btrim(e.numero_emplacement), 120) else 'Exposant' end role
            from public.exposants e
           cross join lateral jsonb_array_elements(case when jsonb_typeof(e.equipe) = 'array' then e.equipe else '[]'::jsonb end) as p(v)
           where p_source = 'exposants' and e.facture_ticket = 'payee' and e.type_contact = 'exposant'
             and e.etape not in ('refuse', 'desiste') and jsonb_typeof(p.v) = 'object') x
   where x.nom <> ''
$$;

-- Met une source à jour : ajoute, met à jour (sauf les zones choisies à la main), supprime ce qui a disparu
-- (ou le garde « retiré » s'il a déjà été pointé). Sans contrôle de droits : appelée par la fonction publique
-- (droits contrôlés) et par les déclencheurs des sources.
create or replace function droits.accreditations_calculer(p_source text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aj int; v_mod int; v_sup int; v_ret int;
begin
  if p_source not in ('artistes', 'equipes', 'exposants') then
    raise exception 'Source inconnue : %', p_source using errcode = '22023';
  end if;
  perform set_config('flore.accreditations_synchro', 'on', true);

  with v as (select * from droits.accreditations_voulues(p_source))
  update public.accreditations a
     set type = v.type, nom = v.nom, structure = v.structure, role = v.role,
         zones = case when a.zones_manuelles then a.zones else v.zones end, retiree_le = null
    from v
   where a.source = v.source and a.source_id = v.source_id and a.source_cle = v.source_cle
     and (a.type, a.nom, a.structure, a.role, a.zones, a.retiree_le)
         is distinct from (v.type, v.nom, v.structure, v.role, case when a.zones_manuelles then a.zones else v.zones end, null::timestamptz);
  get diagnostics v_mod = row_count;

  insert into public.accreditations (type, nom, structure, role, zones, source, source_id, source_cle)
  select v.type, v.nom, v.structure, v.role, v.zones, v.source, v.source_id, v.source_cle
    from droits.accreditations_voulues(p_source) v
   where not exists (select 1 from public.accreditations a
                      where a.source = v.source and a.source_id = v.source_id and a.source_cle = v.source_cle);
  get diagnostics v_aj = row_count;

  with v as (select * from droits.accreditations_voulues(p_source))
  delete from public.accreditations a
   where a.source = p_source and a.arrive_le is null
     and not exists (select 1 from v where v.source_id = a.source_id and v.source_cle = a.source_cle);
  get diagnostics v_sup = row_count;

  with v as (select * from droits.accreditations_voulues(p_source))
  update public.accreditations a set retiree_le = now()
   where a.source = p_source and a.retiree_le is null
     and not exists (select 1 from v where v.source_id = a.source_id and v.source_cle = a.source_cle);
  get diagnostics v_ret = row_count;

  perform set_config('flore.accreditations_synchro', 'off', true);
  return jsonb_build_object('source', p_source, 'ajoutees', v_aj, 'modifiees', v_mod, 'supprimees', v_sup, 'retirees', v_ret);
end;
$$;

-- Qui peut lancer la mise à jour d'une source : l'écriture des invitations, ou l'écriture sur la source elle-même
create or replace function droits.accreditations_peut(p_source text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select droits.peut('invitations', 'ecriture')
      or case p_source
           when 'artistes' then droits.peut('artistes', 'ecriture') or droits.peut('artistes_logistique', 'ecriture')
           when 'equipes' then droits.peut('equipes', 'ecriture')
           when 'exposants' then droits.peut('exposants', 'ecriture')
           else false
         end
$$;

-- accreditations_synchroniser(source) : une source (artistes, equipes, exposants) ou toutes (null).
-- Renvoie le bilan de chaque source mise à jour. Clé secrète acceptée (script de reprise).
create or replace function public.accreditations_synchroniser(p_source text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle boolean := coalesce(current_setting('role', true), '') = 'service_role';
  v_s   text;
  v_res jsonb := '[]'::jsonb;
begin
  if p_source is not null and p_source not in ('artistes', 'equipes', 'exposants') then
    raise exception 'Source inconnue : %', p_source using errcode = '22023';
  end if;
  foreach v_s in array case when p_source is null then array['artistes', 'equipes', 'exposants'] else array[p_source] end loop
    if v_cle or droits.accreditations_peut(v_s) then
      v_res := v_res || jsonb_build_array(droits.accreditations_calculer(v_s));
    end if;
  end loop;
  if v_res = '[]'::jsonb then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return v_res;
end;
$$;

-- Contrôle d'une accréditation : zones connues et rangées, personne venue d'une source modifiée seulement dans sa source
create or replace function droits.accreditations_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_synchro boolean := coalesce(current_setting('flore.accreditations_synchro', true), '') = 'on';
  v_onglet  text;
begin
  new.nom := btrim(new.nom);
  new.structure := nullif(btrim(new.structure), '');
  new.role := nullif(btrim(new.role), '');
  new.note := nullif(btrim(new.note), '');
  if exists (select 1 from unnest(new.zones) as z(code) where not exists (select 1 from public.zones x where x.code = z.code)) then
    raise exception 'Zone inconnue : choisissez parmi les zones du plan.' using errcode = '23514';
  end if;
  new.zones := droits.zones_normaliser(new.zones);

  if not v_synchro then
    if tg_op = 'INSERT' and new.source <> 'manuel' then
      raise exception 'Une accréditation ajoutée ici est de source « manuel ».' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      if new.source is distinct from old.source or new.source_id is distinct from old.source_id or new.source_cle is distinct from old.source_cle then
        raise exception 'La source d''une accréditation ne change pas.' using errcode = '42501';
      end if;
      if old.source <> 'manuel' then
        v_onglet := case old.source when 'artistes' then 'Artistes' when 'equipes' then 'Équipes' else 'Exposants' end;
        if (new.type, new.nom, new.structure, new.role) is distinct from (old.type, old.nom, old.structure, old.role) then
          raise exception 'Cette personne vient de l''onglet % : modifiez-la là-bas.', v_onglet using errcode = '42501';
        end if;
        if old.zones_manuelles and not new.zones_manuelles then
          -- « Revenir aux zones par défaut »
          new.zones := coalesce((select v.zones from droits.accreditations_voulues(old.source) v
                                  where v.source_id = old.source_id and v.source_cle = old.source_cle), new.zones);
        elsif new.zones is distinct from old.zones then
          new.zones_manuelles := true;
        end if;
      end if;
    end if;
  end if;
  if new.source = 'manuel' then new.zones_manuelles := false; end if;
  if tg_op = 'INSERT' and cardinality(new.zones) = 0 then
    new.zones := droits.accreditations_zones(array['type:' || new.type]);
  end if;
  if tg_op = 'INSERT' or new.arrive_le is distinct from old.arrive_le then
    new.arrive_par := case when new.arrive_le is null then null
                           else coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude') end;
  end if;
  return new;
end;
$$;

create or replace function droits.accreditations_regles_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(new.zones) as z(code) where not exists (select 1 from public.zones x where x.code = z.code)) then
    raise exception 'Zone inconnue : choisissez parmi les zones du plan.' using errcode = '23514';
  end if;
  new.zones := droits.zones_normaliser(new.zones);
  new.libelle := nullif(btrim(new.libelle), '');
  return new;
end;
$$;

-- Journal (lu par l'admin complet seulement) : les gestes faits à la main, pas les mises à jour automatiques
create or replace function droits.accreditations_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ligne jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_det   jsonb;
begin
  if coalesce(current_setting('flore.accreditations_synchro', true), '') = 'on' then return null; end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur) into v_det
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par') and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_det is null then return null; end if;
  else
    v_det := v_ligne;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name,
          jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'cle', v_ligne -> 'cle', 'nom', v_ligne -> 'nom')) || v_det);
  return null;
end;
$$;

-- Les sources ont changé : leurs accréditations suivent. Une erreur ici ne bloque jamais la source.
create or replace function droits.accreditations_suivre()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s text;
begin
  foreach v_s in array tg_argv loop
    begin
      perform droits.accreditations_calculer(v_s);
    exception when others then
      raise warning 'Accréditations (%) : mise à jour impossible : %', v_s, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;

create trigger accreditations_avant before insert or update on public.accreditations
  for each row execute function droits.socle_avant();
create trigger accreditations_controler before insert or update on public.accreditations
  for each row execute function droits.accreditations_controler();
create trigger accreditations_journal after insert or update or delete on public.accreditations
  for each row execute function droits.accreditations_journal();

create trigger accreditations_regles_avant before insert or update on public.accreditations_regles
  for each row execute function droits.socle_avant();
create trigger accreditations_regles_controler before insert or update on public.accreditations_regles
  for each row execute function droits.accreditations_regles_controler();
create trigger accreditations_regles_journal after insert or update or delete on public.accreditations_regles
  for each row execute function droits.accreditations_journal();
create trigger accreditations_regles_suivre after insert or update or delete on public.accreditations_regles
  for each statement execute function droits.accreditations_suivre('artistes', 'equipes', 'exposants');

-- Sources : Artistes (nom, statut, accompagnants), Équipes (profils, postes, équipes), Exposants (paiement, personnes)
create trigger accreditations_artistes after insert or update of nom, statut or delete on public.artistes
  for each statement execute function droits.accreditations_suivre('artistes');
create trigger accreditations_artistes_logistique after insert or update of accompagnants_liste or delete on public.artistes_logistique
  for each statement execute function droits.accreditations_suivre('artistes');
create trigger accreditations_exposants
  after insert or update of equipe, facture_ticket, etape, type_contact, nom_affiche, raison_sociale, numero_emplacement or delete
  on public.exposants
  for each statement execute function droits.accreditations_suivre('exposants');
create trigger accreditations_equipes after insert or update on public.outils_docs
  for each row when (new.outil = 'equipes' and new.chemin in ('profils', 'postes', 'equipes'))
  execute function droits.accreditations_suivre('equipes');
create trigger accreditations_equipes_suppr after delete on public.outils_docs
  for each row when (old.outil = 'equipes' and old.chemin in ('profils', 'postes', 'equipes'))
  execute function droits.accreditations_suivre('equipes');

-- ===========================================================================
-- 3. Qui peut quoi (RLS) : la base décide, pas l'écran
-- ===========================================================================
alter table public.accreditations        enable row level security;
alter table public.accreditations_regles enable row level security;

create policy accreditations_lecture on public.accreditations for select to authenticated
  using ((select public.peut('invitations', 'lecture')));
create policy accreditations_ajout on public.accreditations for insert to authenticated
  with check ((select public.peut('invitations', 'ecriture')));
create policy accreditations_modif on public.accreditations for update to authenticated
  using ((select public.peut('invitations', 'ecriture'))) with check ((select public.peut('invitations', 'ecriture')));
create policy accreditations_suppr on public.accreditations for delete to authenticated
  using ((select public.peut('invitations', 'ecriture')));

create policy accreditations_regles_lecture on public.accreditations_regles for select to authenticated
  using ((select public.peut('invitations', 'lecture')));
create policy accreditations_regles_ajout on public.accreditations_regles for insert to authenticated
  with check ((select public.peut('invitations', 'ecriture')));
create policy accreditations_regles_modif on public.accreditations_regles for update to authenticated
  using ((select public.peut('invitations', 'ecriture'))) with check ((select public.peut('invitations', 'ecriture')));
create policy accreditations_regles_suppr on public.accreditations_regles for delete to authenticated
  using ((select public.peut('invitations', 'ecriture')));

-- Journal : l'historique des accréditations n'est lu que par l'admin complet
create policy journal_accreditations_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('accreditations', 'accreditations_regles'));

-- ===========================================================================
-- 4. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.invites_controler(), droits.invitations_partenaires(), public.invitations_partenaires(),
  droits.zones_normaliser(text[]), droits.accreditations_zones(text[]), droits.accreditations_voulues(text),
  droits.accreditations_calculer(text), droits.accreditations_peut(text), public.accreditations_synchroniser(text),
  droits.accreditations_controler(), droits.accreditations_regles_controler(), droits.accreditations_journal(),
  droits.accreditations_suivre() from public, anon;
-- Le calcul sans contrôle n'est jamais appelable directement par un compte connecté
revoke execute on function droits.accreditations_calculer(text), droits.accreditations_voulues(text) from authenticated;
grant execute on function droits.invitations_partenaires(), public.invitations_partenaires(),
  droits.zones_normaliser(text[]), droits.accreditations_zones(text[]), droits.accreditations_peut(text),
  public.accreditations_synchroniser(text) to authenticated;
grant execute on function droits.invites_controler(), droits.invitations_partenaires(), public.invitations_partenaires(),
  droits.zones_normaliser(text[]), droits.accreditations_zones(text[]), droits.accreditations_voulues(text),
  droits.accreditations_calculer(text), droits.accreditations_peut(text), public.accreditations_synchroniser(text),
  droits.accreditations_controler(), droits.accreditations_regles_controler(), droits.accreditations_journal(),
  droits.accreditations_suivre() to service_role;

grant select, insert, update, delete on public.accreditations, public.accreditations_regles to authenticated;
grant all on public.accreditations, public.accreditations_regles to service_role;

alter publication supabase_realtime add table public.accreditations, public.accreditations_regles;

-- ======================================================================
-- 20261211005000_espace_exposant_refonte.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · Refonte de l'espace (11 décembre 2026)
-- Le reste de la refonte (message d'accueil, panier d'options, texte de présentation unique, schéma du stand)
-- se fait dans l'interface, sans changement de structure.
--
-- A. Adresses de connexion (décision de Morgan du 10/12/2026) : l'exposant ajoute lui-même ses collègues, jusqu'à
--    3 adresses au total, sans validation de FLORE.
-- 1. espace_ajouter_acces(email) et espace_retirer_acces(email) : seule voie d'écriture de l'exposant sur
--    exposants.emails_acces (aucune ouverture directe de la table). SECURITY DEFINER, appelant connecté et
--    présent dans emails_acces d'une structure à l'accès ouvert. Adresse valide, normalisée (minuscules, sans
--    espaces), 3 adresses au plus, jamais celle d'une autre structure, d'un admin ou d'un membre du QG (message
--    neutre : on ne dit pas à qui elle appartient). On ne retire ni sa propre adresse ni la dernière.
-- 2. Chaque ajout et chaque retrait est noté au journal (section « acces_exposant », adresse et auteur).
-- 3. Possible à toute date, même après la date limite de la fiche.
-- 4. Aucun e-mail automatique : l'exposant prévient lui-même son collègue. Le hook de création de compte accepte
--    déjà toute adresse de emails_acces d'une structure ouverte : le collègue reçoit son code de connexion.
-- 5. Côté Dashboard, rien ne change : l'équipe modifie toujours les 3 adresses directement (règles existantes).
-- B. Signature dans « Mes engagements » : une seule façon de s'engager sur chaque point. Signer les CGV (code « cgv »)
--    vaut acceptation (exposants.cgv_acceptees passe à vrai) ; signer la charte alimentaire (code « charte_alimentaire »)
--    vaut déclaration sur l'honneur (declaration_honneur, declaration_le). Trigger sur signatures, à toute date.
-- C. Guide exposant (remplace la rubrique « Dossier exposant », table ressources gardée) : table guide_exposant,
--    une ligne par section (ancre unique citée depuis les autres rubriques, markdown, espaces ciblés ou null = tous).
--    Lecture : l'équipe (toutes les sections) et les exposants connectés à l'accès ouvert (sections publiées ; le
--    filtre par espace est fait par l'espace exposant, une section n'a rien de secret). Écriture : admin complet.
--    Le formulaire de l'édition renvoie désormais au « guide exposant » (plus de « dossier exposant »).
-- D. Dégustation autorisée dans tous les espaces (décision du 10/12/2026) : si l'exposant la propose, trois
--    engagements obligatoires s'ajoutent au formulaire (pince, cloche, vitrine réfrigérée pour le frais),
--    avec un lien vers la section « degustation » du guide.
-- Anon : aucun droit.

-- ===========================================================================
-- A. Adresses de connexion
-- ===========================================================================
-- Adresse e-mail normalisée et vérifiée (null si invalide)
create or replace function prive.email_normalise(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when v ~ '^[a-z0-9._%+''-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$'
                and char_length(v) <= 200
                and v !~ '\.\.'
             then v
         end
    from (select lower(regexp_replace(coalesce(p_email, ''), '\s', '', 'g')) as v) x
$$;
revoke execute on function prive.email_normalise(text) from public, anon, authenticated;

-- Ajouter un collègue
create or replace function public.espace_ajouter_acces(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appelant text := public.email_connecte();
  v_email    text := prive.email_normalise(p_email);
  v_id       uuid;
  v_liste    text[];
begin
  if v_appelant is null then
    raise exception 'Connectez-vous pour gérer les accès à votre espace.' using errcode = '42501';
  end if;
  select e.id, e.emails_acces into v_id, v_liste
    from public.exposants e
   where e.acces_ouvert and v_appelant = any (e.emails_acces)
   limit 1
   for update;
  if v_id is null then
    raise exception 'Seules les personnes qui ont accès à cet espace peuvent y ajouter un collègue.' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'Cette adresse e-mail n''est pas valide. Vérifiez-la, par exemple prenom@exemple.fr.';
  end if;
  if v_email = any (v_liste) then
    raise exception 'Cette adresse a déjà accès à votre espace.';
  end if;
  if cardinality(v_liste) >= 3 then
    raise exception 'Votre espace compte déjà 3 adresses, le maximum. Retirez-en une pour en ajouter une autre.';
  end if;
  if exists (select 1 from public.exposants x where x.id <> v_id and v_email = any (x.emails_acces))
     or exists (select 1 from public.admins a where a.email = v_email)
     or exists (select 1 from public.membres m where m.email = v_email) then
    raise exception 'Cette adresse ne peut pas être ajoutée. Pour toute question, écrivez-nous dans Mes demandes.';
  end if;

  -- Le journal automatique de la table est remplacé par la ligne ci-dessous (adresse et auteur)
  perform set_config('flore.qui', 'exposant', true);
  update public.exposants set emails_acces = v_liste || v_email where id = v_id;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'ajout', 'acces_exposant', jsonb_build_object('email', v_email, 'par', v_appelant));

  return jsonb_build_object('fiche', prive.fiche_json(v_id));
end;
$$;

-- Retirer un collègue (jamais sa propre adresse, jamais la dernière)
create or replace function public.espace_retirer_acces(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appelant text := public.email_connecte();
  v_email    text := lower(regexp_replace(coalesce(p_email, ''), '\s', '', 'g'));
  v_id       uuid;
  v_liste    text[];
begin
  if v_appelant is null then
    raise exception 'Connectez-vous pour gérer les accès à votre espace.' using errcode = '42501';
  end if;
  select e.id, e.emails_acces into v_id, v_liste
    from public.exposants e
   where e.acces_ouvert and v_appelant = any (e.emails_acces)
   limit 1
   for update;
  if v_id is null then
    raise exception 'Seules les personnes qui ont accès à cet espace peuvent en retirer un collègue.' using errcode = '42501';
  end if;
  if v_email = v_appelant then
    raise exception 'Vous ne pouvez pas retirer votre propre adresse. Demandez à un collègue de le faire, ou écrivez-nous dans Mes demandes.';
  end if;
  if not (v_email = any (v_liste)) then
    raise exception 'Cette adresse n''a pas accès à votre espace.';
  end if;
  if cardinality(v_liste) <= 1 then
    raise exception 'Votre espace doit garder au moins une adresse de connexion.';
  end if;

  perform set_config('flore.qui', 'exposant', true);
  update public.exposants set emails_acces = array_remove(v_liste, v_email) where id = v_id;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'suppression', 'acces_exposant', jsonb_build_object('email', v_email, 'par', v_appelant));

  return jsonb_build_object('fiche', prive.fiche_json(v_id));
end;
$$;

revoke execute on function public.espace_ajouter_acces(text) from public, anon;
revoke execute on function public.espace_retirer_acces(text) from public, anon;
grant execute on function public.espace_ajouter_acces(text) to authenticated;
grant execute on function public.espace_retirer_acces(text) to authenticated;

comment on function public.espace_ajouter_acces(text) is 'L''exposant connecté ajoute une adresse de connexion à sa structure (3 au plus, aucune adresse d''une autre structure, d''un admin ou d''un membre). Journalisé. Possible à toute date. Aucun e-mail envoyé.';
comment on function public.espace_retirer_acces(text) is 'L''exposant connecté retire une adresse de connexion de sa structure (jamais la sienne ni la dernière). Journalisé. Possible à toute date.';

-- ===========================================================================
-- B. La CGV signée vaut acceptation, la charte signée vaut déclaration sur l'honneur
-- ===========================================================================
create or replace function prive.signatures_engagements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  select d.code into v_code from public.documents_a_signer d where d.id = new.document_id;
  -- La signature est déjà au journal (espace_signer) : pas de seconde ligne pour ces deux cases
  perform set_config('flore.qui', 'exposant', true);
  if v_code = 'cgv' then
    update public.exposants set cgv_acceptees = true where id = new.exposant_id and not cgv_acceptees;
  elsif v_code = 'charte_alimentaire' then
    update public.exposants set declaration_honneur = true, declaration_le = coalesce(declaration_le, new.signe_le)
     where id = new.exposant_id and not declaration_honneur;
  end if;
  return null;
end;
$$;
revoke execute on function prive.signatures_engagements() from public, anon, authenticated;

create trigger signatures_engagements after insert on public.signatures
  for each row execute function prive.signatures_engagements();

-- ===========================================================================
-- C. Guide exposant
-- ===========================================================================
create table public.guide_exposant (
  id       uuid primary key default gen_random_uuid(),
  ancre    text not null unique check (ancre ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(ancre) <= 60),
  ordre    integer not null default 0,
  titre    text not null check (char_length(titre) between 2 and 200),
  contenu  text not null default '' check (char_length(contenu) <= 50000),
  espaces  text[] check (espaces is null or (cardinality(espaces) >= 1 and espaces <@ array['jardin', 'boutique', 'foodtruck', 'cocon'])),
  publie   boolean not null default false,
  cree_le  timestamptz not null default now(),
  maj_le   timestamptz not null default now(),
  maj_par  text check (char_length(maj_par) <= 200)
);
comment on table public.guide_exposant is 'Guide exposant FLORE, section par section (markdown). ancre : identifiant stable cité par les liens « Voir le guide » de l''espace exposant (#/guide/<ancre>). espaces null = toutes les sections. Lecture exposant : sections publiées. Écriture : admin complet.';

create or replace function prive.guide_exposant_maj()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'claude');
  new.ancre := lower(btrim(new.ancre));
  return new;
end;
$$;
revoke execute on function prive.guide_exposant_maj() from public, anon, authenticated;
create trigger guide_exposant_maj before insert or update on public.guide_exposant
  for each row execute function prive.guide_exposant_maj();

alter table public.guide_exposant enable row level security;
create policy guide_exposant_lecture on public.guide_exposant for select to authenticated
  using ((select public.est_admin()) or (publie and (select public.mon_exposant_id()) is not null));
create policy guide_exposant_ajout on public.guide_exposant for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy guide_exposant_modif on public.guide_exposant for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy guide_exposant_suppr on public.guide_exposant for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.guide_exposant from public, anon;
grant select, insert, update, delete on public.guide_exposant to authenticated;

-- Le formulaire de l'édition parle du guide exposant (le « dossier exposant » n'existe plus)
update public.parametres
   set formulaire = replace(formulaire::text, 'dossier exposant', 'guide exposant')::jsonb
 where formulaire is not null and formulaire::text like '%dossier exposant%';

-- Dégustation (décision de Morgan du 10/12/2026) : autorisée dans tous les espaces, aux mêmes conditions.
-- Si l'exposant répond « oui » à `degustation`, trois engagements obligatoires s'affichent juste en dessous
-- (même mécanisme que les règles de la friteuse : `si` sur une réponse). `guide` = ancre de guide_exposant.
-- Sans effet si le formulaire n'a pas de question `degustation` ; ne s'ajoute qu'une fois.
update public.parametres p
   set formulaire = (
     select jsonb_agg(x.q order by x.n, x.k)
       from (
         select f.n, 0 as k,
                case when f.q ->> 'id' = 'degustation'
                     then f.q || jsonb_build_object(
                       'aide', 'Autorisée dans tous les espaces, aux mêmes conditions : une pince pour servir, les produits à goûter sous cloche, le frais en vitrine réfrigérée.',
                       'guide', 'degustation')
                     else f.q end as q
           from jsonb_array_elements(p.formulaire) with ordinality f(q, n)
         union all
         select f.n, d.k, d.q
           from jsonb_array_elements(p.formulaire) with ordinality f(q, n)
          cross join (values
            (1, '{"id":"degustation_pince","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Je sers avec une pince."}'::jsonb),
            (2, '{"id":"degustation_cloche","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Les produits à goûter sont sous une cloche ou un support fermé."}'::jsonb),
            (3, '{"id":"degustation_froid","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Si je propose des produits frais à goûter, ils sont dans une vitrine réfrigérée."}'::jsonb)
          ) d(k, q)
          where f.q ->> 'id' = 'degustation'
       ) x)
 where exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'degustation')
   and not exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'degustation_pince');

-- ======================================================================
-- 20261211010000_mes_messages_libelle.sql
-- ======================================================================
-- La rubrique « Mes demandes » s'appelle désormais « Mes messages » : les messages d'erreur des fonctions suivent.
-- Réécriture de chaque fonction concernée à partir de sa propre définition (droits, SECURITY DEFINER et search_path conservés).
do $$
declare
  r record;
begin
  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'prive', 'droits')
      and p.prosrc like '%Mes demandes%'
  loop
    execute replace(pg_get_functiondef(r.oid), 'Mes demandes', 'Mes messages');
  end loop;
end
$$;

-- ======================================================================
-- 20261211020000_produits_ingredients.sql
-- ======================================================================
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

-- ======================================================================
-- 20261211030000_produits_emballes.sql
-- ======================================================================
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

-- ======================================================================
-- 20261211040000_parcours_produits_verifies.sql
-- ======================================================================
-- Parcours exposant en 5 temps (11/12/2026) : repère « produits vérifiés » et produits dans la fiche publique.
-- 1. Le comité marque les produits vérifiés (date et auteur) ; toute vraie modification des produits efface ce repère.
-- 2. La fiche publique (instantané publié sur le site) contient les produits : mentions, composition, allergènes, prix.
--    Les photos d'étiquettes restent privées (preuves pour le comité).

alter table public.exposants
  add column if not exists produits_verifies_le timestamptz,
  add column if not exists produits_verifies_par text check (char_length(produits_verifies_par) <= 200);

-- Auteur du repère : toujours la personne connectée, jamais une valeur envoyée
create or replace function prive.produits_verifies_auteur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.produits_verifies_le is distinct from old.produits_verifies_le then
    new.produits_verifies_par := case when new.produits_verifies_le is null then null
                                      else coalesce(public.email_connecte(), 'claude') end;
  else
    new.produits_verifies_par := old.produits_verifies_par;
  end if;
  return new;
end;
$$;
revoke execute on function prive.produits_verifies_auteur() from public, anon, authenticated;
drop trigger if exists exposants_produits_verifies on public.exposants;
create trigger exposants_produits_verifies before update on public.exposants
  for each row execute function prive.produits_verifies_auteur();

-- Une vraie modification des produits (pas un simple réenregistrement à l'identique) efface le repère
create or replace function prive.produits_a_reverifier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.exposants
     set produits_verifies_le = null
   where id = coalesce(new.exposant_id, old.exposant_id)
     and produits_verifies_le is not null;
  return null;
end;
$$;
revoke execute on function prive.produits_a_reverifier() from public, anon, authenticated;
drop trigger if exists produits_reverifier_ajout on public.produits;
drop trigger if exists produits_reverifier_modif on public.produits;
create trigger produits_reverifier_ajout after insert or delete on public.produits
  for each row execute function prive.produits_a_reverifier();
create trigger produits_reverifier_modif after update on public.produits
  for each row
  when (row(old.nom, old.sans_gluten, old.sans_lactose, old.vegan, old.source, old.allergenes, old.frais, old.composition,
            old.prix_public, old.format_mini, old.ingredients, old.emballe, old.etiquettes)
        is distinct from
        row(new.nom, new.sans_gluten, new.sans_lactose, new.vegan, new.source, new.allergenes, new.frais, new.composition,
            new.prix_public, new.format_mini, new.ingredients, new.emballe, new.etiquettes))
  execute function prive.produits_a_reverifier();

-- Fiche publique : les produits en plus de la communication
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
             else '[]'::jsonb end,
           'produits', (
              select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                       'nom', x.nom, 'sans_gluten', x.sans_gluten, 'sans_lactose', x.sans_lactose, 'vegan', x.vegan,
                       'emballe', x.emballe, 'composition', case when x.emballe then null else x.composition end,
                       'allergenes', to_jsonb(x.allergenes), 'prix_public', x.prix_public, 'format_mini', x.format_mini))
                     order by x.ordre, x.cree_le), '[]'::jsonb)
                from public.produits x where x.exposant_id = e.id))
    from public.exposants e
   where e.id = p_id
$$;
revoke execute on function prive.contenu_public(uuid) from public, anon, authenticated;

-- ======================================================================
-- 20261211050000_espace_ainterexpo.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace Ainterexpo : boutique d'options, questions, plan d'exploitation
-- Le gestionnaire du site d'accueil (Ainterexpo) se connecte au QG par code e-mail et voit trois onglets seulement :
-- Boutique (les vrais coûts des options du site), Questions (nos questions sur le site), Plan (exploitation).
-- Il corrige lui-même ; tout arrive en direct chez l'admin, rien n'est recopié à la main.
--
--   rubrique « ainterexpo »        seule rubrique de ce compte : aucun exposant, aucune compta, aucun prix de revente
--   ainterexpo_articles            la grille du site (coût HT, unité, stock, photo, statut) ; option_code relie
--                                  un article à options_catalogue, sans jamais exposer le prix exposant
--   questions_site                 nos questions sur le site, ses réponses (une par question)
--   validations_exploitation       « OK exploitation » ou « Problème » sur un emplacement, un hall ou une zone
--   ainterexpo_journal             chaque modification, champ par champ (table, ligne, champ, avant, après, par, le)
--   ainterexpo_plan()              le plan sans données exposant : numéro, hall, type, phase, eau, kW, géométrie,
--                                  nom d'enseigne si l'emplacement est attribué ; jamais contact, e-mail ni montant
--   bucket privé « ainterexpo »    photos des articles (articles/<code>/<fichier>)
--
-- Le compte du site écrit SEULEMENT par les fonctions ainterexpo_article_maj, ainterexpo_article_ajouter,
-- ainterexpo_question_repondre et ainterexpo_valider (security definer), qui ne touchent que ses champs.
-- Elles n'écrivent jamais option_code, ce_qu_on_sait, source ni vu_par_morgan_le, et aucun prix exposant :
-- options_catalogue ne change que par l'admin (clic « Je valide » dans le QG).
-- Les tables sont créées vides : elles se remplissent dans la base, jamais dans ce dépôt public.
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.

-- ===========================================================================
-- 1. La rubrique (14 rubriques)
-- ===========================================================================
alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo'));

create or replace function droits.mes_acces()
returns table (rubrique text, cible text, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rubrique, null::text, 'ecriture'::text
    from unnest(array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                      'artistes_contrats', 'artistes_logistique', 'technique', 'equipes', 'invitations',
                      'compta', 'association', 'ainterexpo']) as r(rubrique)
   where public.est_admin_complet()
  union all
  select a.rubrique, a.cible, a.niveau
    from public.acces a
    join public.membres m on m.email = a.email
   where m.email = public.email_connecte()
     and m.actif
     and not public.est_admin_complet()
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
create table public.ainterexpo_articles (
  code                   text primary key check (code ~ '^[a-z0-9_]{2,60}$'),
  categorie              text not null check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere',
                                                            'mobilier', 'services', 'cuisson')),
  libelle                text not null check (char_length(btrim(libelle)) between 1 and 200),
  description            text check (char_length(description) <= 2000),
  unite                  text not null default 'piece' check (unite in ('piece', 'ml', 'm2', 'forfait', 'jour', 'quart_heure')),
  cout_ht                numeric(10, 2) check (cout_ht is null or (cout_ht >= 0 and cout_ht <= 100000)),
  stock                  integer check (stock is null or (stock >= 0 and stock <= 100000)),
  dimensions             text check (char_length(dimensions) <= 200),
  photo_path             text check (char_length(photo_path) <= 300),
  statut                 text not null default 'a_chiffrer'
                         check (statut in ('a_chiffrer', 'a_confirmer', 'confirme', 'propose_ainterexpo', 'pas_propose')),
  ce_qu_on_sait          text check (char_length(ce_qu_on_sait) <= 2000),
  source                 text check (char_length(source) <= 500),
  commentaire_ainterexpo text check (char_length(commentaire_ainterexpo) <= 2000),
  option_code            text references public.options_catalogue (code) on update cascade on delete set null,
  ordre                  integer not null default 0,
  cree_le                timestamptz not null default now(),
  maj_le                 timestamptz not null default now(),
  maj_par                text check (char_length(maj_par) <= 200),
  vu_par_morgan_le       timestamptz
);
create index ainterexpo_articles_categorie on public.ainterexpo_articles (categorie, ordre);

create table public.questions_site (
  num              integer primary key check (num between 1 and 10000),
  theme            text not null check (char_length(btrim(theme)) between 1 and 80),
  question         text not null check (char_length(btrim(question)) between 1 and 2000),
  ce_qu_on_sait    text check (char_length(ce_qu_on_sait) <= 2000),
  source           text check (char_length(source) <= 500),
  reponse          text check (reponse in ('ok', 'corrige', 'repond', 'pas_propose', 'ne_sait_pas')),
  "precision"      text check (char_length("precision") <= 4000),
  repondu_le       timestamptz,
  repondu_par      text check (char_length(repondu_par) <= 200),
  vu_par_morgan_le timestamptz,
  ordre            integer not null default 0,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now()
);
create index questions_site_theme on public.questions_site (theme, ordre, num);

create table public.validations_exploitation (
  id          uuid primary key default gen_random_uuid(),
  cible_type  text not null check (cible_type in ('emplacement', 'hall', 'zone')),
  cible       text not null check (char_length(btrim(cible)) between 1 and 60),
  statut      text not null check (statut in ('ok', 'probleme')),
  commentaire text check (char_length(commentaire) <= 2000),
  par         text check (char_length(par) <= 200),
  le          timestamptz not null default now(),
  traite_le   timestamptz,
  traite_par  text check (char_length(traite_par) <= 200),
  unique (cible_type, cible),
  check (statut = 'ok' or char_length(btrim(coalesce(commentaire, ''))) > 0)
);

create table public.ainterexpo_journal (
  id        bigint generated always as identity primary key,
  table_nom text not null,
  ligne     text not null,
  champ     text not null,
  avant     text,
  apres     text,
  par       text,
  le        timestamptz not null default now()
);
create index ainterexpo_journal_le on public.ainterexpo_journal (le desc);

-- ===========================================================================
-- 3. Horodatage et journal
-- ===========================================================================
-- maj_le et maj_par suivent chaque vraie modification ; marquer « Vu » (vu_par_morgan_le) ne compte pas comme une modification
create or replace function droits.ainterexpo_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'vu_par_morgan_le' - 'maj_le' - 'maj_par') = (to_jsonb(old) - 'vu_par_morgan_le' - 'maj_le' - 'maj_par') then
      new.maj_le := old.maj_le;
      if tg_table_name = 'ainterexpo_articles' then new.maj_par := old.maj_par; end if;
      return new;
    end if;
  end if;
  new.maj_le := now();
  if tg_table_name = 'ainterexpo_articles' then new.maj_par := v_qui; end if;
  return new;
end;
$$;

create trigger ainterexpo_articles_avant before insert or update on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_avant();
create trigger questions_site_avant before insert or update on public.questions_site
  for each row execute function droits.ainterexpo_avant();

-- Une ligne de journal par champ modifié (avant, après) ; l'ajout et la suppression en une ligne
create or replace function droits.ainterexpo_journaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne text;
  v_new   jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  v_ligne := coalesce(v_new, v_old) ->> (case tg_table_name
                                            when 'ainterexpo_articles' then 'code'
                                            when 'questions_site' then 'num'
                                            else 'id' end);
  if tg_table_name = 'validations_exploitation' then
    v_ligne := (coalesce(v_new, v_old) ->> 'cible_type') || ' ' || (coalesce(v_new, v_old) ->> 'cible');
  end if;
  if tg_op = 'INSERT' then
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    values (tg_table_name, v_ligne, '(ajout)', null,
            coalesce(v_new ->> 'libelle', v_new ->> 'question', v_new ->> 'statut'), v_qui);
  elsif tg_op = 'DELETE' then
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    values (tg_table_name, v_ligne, '(suppression)', v_old::text, null, v_qui);
  else
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    select tg_table_name, v_ligne, n.cle, v_old ->> n.cle, v_new ->> n.cle, v_qui
      from jsonb_each(v_new) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'vu_par_morgan_le', 'le', 'par')
       and (v_old -> n.cle) is distinct from n.valeur;
  end if;
  return null;
end;
$$;

create trigger ainterexpo_articles_journal after insert or update or delete on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_journaliser();
create trigger questions_site_journal after insert or update or delete on public.questions_site
  for each row execute function droits.ainterexpo_journaliser();
create trigger validations_exploitation_journal after insert or update or delete on public.validations_exploitation
  for each row execute function droits.ainterexpo_journaliser();

-- ===========================================================================
-- 4. Règles d'accès : lecture pour la rubrique, écriture directe pour l'admin complet seulement
-- ===========================================================================
alter table public.ainterexpo_articles enable row level security;
alter table public.questions_site enable row level security;
alter table public.validations_exploitation enable row level security;
alter table public.ainterexpo_journal enable row level security;

create policy ainterexpo_articles_lecture on public.ainterexpo_articles for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));
create policy ainterexpo_articles_ajout on public.ainterexpo_articles for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy ainterexpo_articles_modif on public.ainterexpo_articles for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy ainterexpo_articles_suppr on public.ainterexpo_articles for delete to authenticated
  using ((select public.est_admin_complet()));

create policy questions_site_lecture on public.questions_site for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));
create policy questions_site_ajout on public.questions_site for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy questions_site_modif on public.questions_site for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy questions_site_suppr on public.questions_site for delete to authenticated
  using ((select public.est_admin_complet()));

-- Les validations : lues par la rubrique et par le plan (l'admin les voit sur les emplacements)
create policy validations_exploitation_lecture on public.validations_exploitation for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')) or (select public.peut('plan', 'lecture')));
create policy validations_exploitation_modif on public.validations_exploitation for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy validations_exploitation_suppr on public.validations_exploitation for delete to authenticated
  using ((select public.est_admin_complet()));

create policy ainterexpo_journal_lecture on public.ainterexpo_journal for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));

grant select, insert, update, delete on public.ainterexpo_articles, public.questions_site to authenticated;
grant select, update, delete on public.validations_exploitation to authenticated;
grant select on public.ainterexpo_journal to authenticated;
grant all on public.ainterexpo_articles, public.questions_site, public.validations_exploitation,
             public.ainterexpo_journal to service_role;

-- ===========================================================================
-- 5. Fonctions d'écriture du compte du site (ses champs seulement)
-- ===========================================================================
create or replace function droits.ainterexpo_ecrire()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.peut('ainterexpo', 'ecriture') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce(public.email_connecte(), 'claude');
end;
$$;

-- Une photo d'article : dans le bucket ainterexpo, sous articles/<code>/, et réellement envoyée
create or replace function droits.ainterexpo_photo_valide(p_code text, p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_chemin like 'articles/' || p_code || '/%'
     and p_chemin !~ '\.\.'
     and exists (select 1 from storage.objects o where o.bucket_id = 'ainterexpo' and o.name = p_chemin);
$$;

-- Corriger un article. Tous les champs sont envoyés (l'écran renvoie les valeurs affichées).
-- p_statut : « confirme » (prix vérifié) ou « pas_propose » ; un article ajouté par le site garde son statut bleu.
-- p_photo_path : null = inchangée, '' = retirer la photo.
create or replace function public.ainterexpo_article_maj(
  p_code text, p_cout_ht numeric, p_unite text, p_stock integer, p_dimensions text, p_commentaire text,
  p_statut text, p_photo_path text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
  v_statut text;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Article introuvable.'; end if;
  if p_statut not in ('confirme', 'pas_propose') then
    raise exception 'Statut refusé : « Prix OK », « Enregistrer » ou « On ne le propose pas ».';
  end if;
  if p_statut = 'confirme' and p_cout_ht is null then
    raise exception 'Indiquez le prix HT avant de le confirmer.';
  end if;
  if p_unite not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoyez-la d''abord.';
  end if;
  v_statut := case when v_art.statut = 'propose_ainterexpo' and p_statut = 'confirme' then 'propose_ainterexpo' else p_statut end;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set cout_ht                = p_cout_ht,
         unite                  = p_unite,
         stock                  = p_stock,
         dimensions             = nullif(btrim(p_dimensions), ''),
         commentaire_ainterexpo = nullif(btrim(p_commentaire), ''),
         statut                 = v_statut,
         photo_path             = case when p_photo_path is null then photo_path else nullif(p_photo_path, '') end
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

-- Ajouter un article que la grille n'avait pas (statut « propose_ainterexpo », bleu)
create or replace function public.ainterexpo_article_ajouter(
  p_categorie text, p_libelle text, p_cout_ht numeric, p_unite text, p_stock integer default null,
  p_dimensions text default null, p_commentaire text default null, p_description text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text := droits.ainterexpo_ecrire();
  v_base text;
  v_code text;
  v_n    integer := 1;
  v_art  public.ainterexpo_articles;
begin
  if (select count(*) from public.ainterexpo_articles) >= 400 then
    raise exception 'La boutique compte déjà 400 articles.';
  end if;
  if char_length(btrim(coalesce(p_libelle, ''))) = 0 then raise exception 'Indiquez le nom de l''article.'; end if;
  v_base := 'ax_' || left(trim(both '_' from regexp_replace(lower(translate(btrim(p_libelle),
              'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa')), '[^a-z0-9]+', '_', 'g')), 40);
  if v_base = 'ax_' then v_base := 'ax_article'; end if;
  v_code := v_base;
  while exists (select 1 from public.ainterexpo_articles where code = v_code) loop
    v_n := v_n + 1; v_code := v_base || '_' || v_n;
  end loop;
  perform set_config('flore.qui', v_qui, true);
  insert into public.ainterexpo_articles (code, categorie, libelle, description, unite, cout_ht, stock, dimensions,
                                          commentaire_ainterexpo, statut, ordre)
  values (v_code, p_categorie, btrim(p_libelle), nullif(btrim(p_description), ''), coalesce(p_unite, 'piece'),
          p_cout_ht, p_stock, nullif(btrim(p_dimensions), ''), nullif(btrim(p_commentaire), ''), 'propose_ainterexpo', 1000)
  returning * into v_art;
  return v_art;
end;
$$;

-- Répondre à une question ; p_reponse null retire la réponse (annuler)
create or replace function public.ainterexpo_question_repondre(p_num integer, p_reponse text, p_precision text default null)
returns public.questions_site
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_q   public.questions_site;
begin
  if p_reponse is not null and p_reponse not in ('ok', 'corrige', 'repond', 'pas_propose', 'ne_sait_pas') then
    raise exception 'Réponse inconnue.';
  end if;
  if p_reponse in ('corrige', 'repond') and char_length(btrim(coalesce(p_precision, ''))) = 0 then
    raise exception 'Écrivez votre réponse dans le champ.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  update public.questions_site
     set reponse     = p_reponse,
         "precision" = case when p_reponse is null then null else nullif(btrim(p_precision), '') end,
         repondu_le  = case when p_reponse is null then null else now() end,
         repondu_par = case when p_reponse is null then null else v_qui end
   where num = p_num
  returning * into v_q;
  if not found then raise exception 'Question introuvable.'; end if;
  return v_q;
end;
$$;

-- « OK exploitation » ou « Problème » (commentaire obligatoire) sur un emplacement, un hall ou une zone ;
-- p_statut null retire la validation (annuler). Une nouvelle validation rouvre un problème déjà traité.
create or replace function public.ainterexpo_valider(p_cible_type text, p_cible text, p_statut text, p_commentaire text default null)
returns public.validations_exploitation
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_v   public.validations_exploitation;
  v_c   text := btrim(coalesce(p_cible, ''));
begin
  if p_cible_type = 'emplacement' then
    if not exists (select 1 from public.emplacements e where e.num = v_c and e.statut <> 'retire') then
      raise exception 'Emplacement introuvable.';
    end if;
  elsif p_cible_type = 'hall' then
    if not exists (select 1 from public.emplacements e where e.hall = v_c) then raise exception 'Hall introuvable.'; end if;
  elsif p_cible_type = 'zone' then
    if not exists (select 1 from public.zones z where z.code = v_c) then raise exception 'Zone introuvable.'; end if;
  else
    raise exception 'Cible inconnue.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  if p_statut is null then
    delete from public.validations_exploitation where cible_type = p_cible_type and cible = v_c;
    return null;
  end if;
  if p_statut not in ('ok', 'probleme') then raise exception 'Statut inconnu.'; end if;
  if p_statut = 'probleme' and char_length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Décrivez le problème en quelques mots.';
  end if;
  insert into public.validations_exploitation (cible_type, cible, statut, commentaire, par, le)
  values (p_cible_type, v_c, p_statut, nullif(btrim(p_commentaire), ''), v_qui, now())
  on conflict (cible_type, cible) do update
    set statut = excluded.statut, commentaire = excluded.commentaire, par = excluded.par, le = now(),
        traite_le = null, traite_par = null
  returning * into v_v;
  return v_v;
end;
$$;

-- Le plan d'exploitation : jamais de contact, d'e-mail, de téléphone, de note interne ni de montant
create or replace function public.ainterexpo_plan()
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric, attribue boolean, enseigne text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.num, e.hall, e.type, e.libelle, e.largeur, e.profondeur, e.surface, e.phase, e.eau, e.kw,
         e.x, e.y, e.rotation, (e.statut = 'attribue'),
         case when e.statut = 'attribue' then x.nom_affiche end
    from public.emplacements e
    left join public.exposants x on x.id = e.exposant_id
   where e.statut <> 'retire'
     and public.peut('ainterexpo', 'lecture')
   order by e.hall, e.num
$$;

-- Les zones du plan (géométrie et libellé seulement)
create or replace function public.ainterexpo_zones()
returns table (code text, libelle text, couleur text, geometrie jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select z.code, z.libelle, z.couleur, z.geometrie
    from public.zones z
   where public.peut('ainterexpo', 'lecture')
   order by z.ordre, z.code
$$;

revoke execute on function droits.ainterexpo_avant(), droits.ainterexpo_journaliser(), droits.ainterexpo_ecrire(),
  droits.ainterexpo_photo_valide(text, text) from public, anon, authenticated;
revoke execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text),
  public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text),
  public.ainterexpo_question_repondre(integer, text, text),
  public.ainterexpo_valider(text, text, text, text),
  public.ainterexpo_plan(), public.ainterexpo_zones() from public, anon;
grant execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text),
  public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text),
  public.ainterexpo_question_repondre(integer, text, text),
  public.ainterexpo_valider(text, text, text, text),
  public.ainterexpo_plan(), public.ainterexpo_zones() to authenticated;

-- ===========================================================================
-- 6. Photos des articles : bucket privé « ainterexpo », dossier articles/<code>/
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ainterexpo', 'ainterexpo', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_ainterexpo_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'lecture')));
create policy "flore_ainterexpo_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'ainterexpo'
              and (storage.foldername(name))[1] = 'articles'
              and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2])
              and (select public.peut('ainterexpo', 'ecriture')));
create policy "flore_ainterexpo_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'ecriture')))
  with check (bucket_id = 'ainterexpo'
              and (storage.foldername(name))[1] = 'articles'
              and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2])
              and (select public.peut('ainterexpo', 'ecriture')));
create policy "flore_ainterexpo_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'ecriture')));

-- ===========================================================================
-- 7. Temps réel : chaque correction arrive en direct chez l'admin
-- ===========================================================================
alter publication supabase_realtime add table public.ainterexpo_articles, public.questions_site,
  public.validations_exploitation, public.ainterexpo_journal;

-- ======================================================================
-- 20261212010000_qg_equipes.sql
-- ======================================================================
-- FLORE 2027 · QG · Équipes et bénévoles natifs, candidatures bénévoles publiques
-- Onglet Équipes de admin.flore-festival.fr (écran natif à venir dans le dépôt flore-admin).
--
-- Pourquoi : l'outil Équipes rangeait tout dans outils_docs, une ligne JSON par objet. La base ne contrôlait pas la forme,
-- ne pouvait cacher aucun champ (quiconque lisait la rubrique equipes lisait aussi téléphones, e-mails et notes), donnait
-- une accréditation à chaque profil sans condition (un candidat refusé aurait été accrédité), et une équipe recréée par
-- l'outil recevait un identifiant aléatoire qui lui faisait perdre ses zones. Rien n'existait pour recevoir une candidature
-- bénévole, l'accepter ou la refuser, ni pour pointer une arrivée le jour J.
--
--   equipes                  les pôles : code stable (les règles d'accréditation « equipe:<code> » s'y rattachent, il ne
--                            change jamais), nom, couleur (4 au plus), responsable, canal radio, mission, ordre
--   personnes                identité, type (bénévole, comité, bureau, pro), statut (candidat, en attente, accepté,
--                            refusé, retiré), équipe, créneaux disponibles, missions souhaitées, compétences, taille,
--                            majorité, consentement daté, source (QG, candidature, reprise)
--   personnes_coordonnees    téléphone, e-mail, ville, message du candidat, notes : à part, lisibles et modifiables
--                            seulement avec la rubrique equipes en écriture (le directeur technique en lecture ne les voit pas)
--   postes                   équipe, espace (liste simple), jour, début, fin (passage de minuit admis), besoin, clé,
--                            matériel, mission ; créneaux couverts calculés par la base
--   affectations             une personne sur un poste (unique), pointage du jour J (arrive_le, arrive_par)
--
--   benevole_candidater(...) candidature publique (page /benevoles/ du site) : seule fonction exécutable par anon, et
--                            seulement quand Morgan ouvre les candidatures (parametres.benevoles_candidatures_ouvertes,
--                            faux par défaut) : fermées, rien n'est ouvert aux visiteurs anonymes (scripts/verifier-anon.sql
--                            et le contrôle de tests/base.mjs restent vides). Fermées, un visiteur anonyme reçoit un refus
--                            de droit (code 42501, que la page traduit par « Les candidatures ouvriront bientôt. ») et un
--                            compte connecté reçoit directement cette phrase. Champs contrôlés (aucun signe < ou >, aucun
--                            caractère de contrôle, aucun caractère invisible ou qui change le sens d'écriture dans le
--                            prénom, le nom et la ville), créneaux de la page seulement (jamais le démontage du dimanche),
--                            champ piège, plafond de 3 000. Adresse déjà connue : même chemin de travail qu'une adresse
--                            nouvelle et même réponse (ni le message ni le temps de réponse ne disent qu'elle existe).
--                            Aucun e-mail n'est envoyé.
--   benevole_decider(personne, statut), equipes_affecter(poste, personne), equipes_retirer(affectation),
--   benevole_pointer(affectation, arrive), equipes_etat() : rubrique equipes (écriture, sauf equipes_etat en lecture).
--
-- Statut : seulement par benevole_decider (contrôle de majorité). Un ajout par l'API arrive « candidat » (bénévole) ou
-- « accepte » (comité, bureau, pro). Seule une personne acceptée compte (badge, zones, postes) : changer son type ne donne
-- jamais rien à un candidat, ni à une personne en attente, refusée ou retirée. Une personne qui n'est plus acceptée libère
-- ses postes non pointés. Un nouvel horaire de poste ne met personne sur deux postes au même moment. La date de
-- consentement (preuve) est posée par la base et ne change plus.
--
-- Accréditations (onglet Invitations) : la source « equipes » lit désormais ces tables, et seulement les personnes
-- acceptées. Bascule sans perte : tant que la reprise n'a pas eu lieu (parametres.equipes_natives_le vide), les
-- accréditations restent celles de l'ancien outil (outils_docs), aucune personne ne s'ajoute dans le QG, et personne n'est
-- accepté ni placé (benevole_decider, equipes_affecter). Seule la reprise (source « reprise », clé secrète) fait
-- basculer : par l'API, même pour l'admin complet, equipes_natives_le ne passe jamais de vide à rempli. Une personne
-- reprise avec son ancien identifiant (ancien_id) garde son accréditation (même ligne, mêmes zones choisies à la main,
-- même pointage).
--
-- Droits : rubrique equipes (lecture : voir ; écriture : ajouter, décider, placer, pointer, lire les coordonnées).
-- Coordonnées : un compte sans l'écriture reçoit « Accès refusé. » avant toute recherche (aucune adresse ne se devine).
-- Journal des 5 tables lu par l'admin complet seulement, sans aucune coordonnée en clair.
-- Aucune donnée ici (dépôt public) : la reprise des données de l'outil se fait par script local, hors dépôt.
-- Les anciennes données (outils_docs, outil « equipes ») ne sont ni modifiées ni supprimées.

-- ===========================================================================
-- 1. Réglages : interrupteur des candidatures, bascule de la source des accréditations
-- ===========================================================================
alter table public.parametres
  add column benevoles_candidatures_ouvertes boolean not null default false,
  add column equipes_natives_le timestamptz;

comment on column public.parametres.benevoles_candidatures_ouvertes is
  'Candidatures bénévoles publiques (benevole_candidater) : faux tant que Morgan n''a pas donné son feu vert. Vrai : anon reçoit le droit d''appeler la fonction ; faux : il le perd. Réglé par l''admin complet.';
comment on column public.parametres.equipes_natives_le is
  'Date à laquelle les tables Équipes (personnes, equipes, postes) sont devenues la source des accréditations (posée par la reprise). Vide : l''ancien outil (outils_docs) reste la source et aucune personne ne s''ajoute dans le QG.';

-- ===========================================================================
-- 2. Listes fermées (une seule définition, reprise par les contrôles et la candidature)
-- ===========================================================================
-- Créneaux : vendredi 16 avril (installation), samedi 17 avril (matin, après-midi, soirée et fermeture),
-- dimanche 18 avril (démontage, jamais proposé sur la page publique)
create or replace function droits.equipes_creneaux_liste()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['ven_installation', 'sam_matin', 'sam_apres_midi', 'sam_soir', 'dim_demontage']::text[]
$$;

-- Missions souhaitées (formulaire de la page /benevoles/)
create or replace function droits.equipes_missions_liste()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['installation', 'accueil', 'information', 'bars', 'coulisses', 'logistique', 'proprete', 'indifferent']::text[]
$$;

-- Les créneaux qu'un poste couvre. Samedi : matin avant 13 h, après-midi de 13 h à 18 h, soirée et fermeture après 18 h.
-- Une fin plus tôt que le début passe minuit.
create or replace function droits.equipes_creneaux(p_jour text, p_debut time, p_fin time)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_jour
           when 'vendredi' then array['ven_installation']::text[]
           when 'dimanche' then array['dim_demontage']::text[]
           when 'samedi' then array_remove(array[
                  case when x.d < 780 then 'sam_matin' end,
                  case when x.d < 1080 and x.f > 780 then 'sam_apres_midi' end,
                  case when x.f > 1080 then 'sam_soir' end]::text[], null)
           else '{}'::text[]
         end
    from (select (extract(epoch from p_debut) / 60)::int as d,
                 (extract(epoch from p_fin) / 60)::int + case when p_fin <= p_debut then 1440 else 0 end as f) x
$$;

-- La plage d'un poste en minutes depuis le vendredi 0 h : deux postes se chevauchent si leurs plages se recouvrent
create or replace function droits.equipes_plage(p_jour text, p_debut time, p_fin time)
returns int4range
language sql
immutable
set search_path = ''
as $$
  select int4range(x.o + x.d, x.o + x.f)
    from (select case p_jour when 'vendredi' then 0 when 'samedi' then 1440 else 2880 end as o,
                 (extract(epoch from p_debut) / 60)::int as d,
                 (extract(epoch from p_fin) / 60)::int + case when p_fin <= p_debut then 1440 else 0 end as f) x
$$;

-- Une personne compte (placement, accréditation) seulement si elle est acceptée, quel que soit son type. Le statut ne
-- change que par benevole_decider (contrôle de majorité) : un changement de type ne fait jamais compter un candidat.
-- Comité, bureau et pros ajoutés dans le QG arrivent déjà « accepte » (droits.personnes_controler).
create or replace function droits.personne_active(p_statut text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_statut = 'accepte', false)
$$;

-- Le rôle écrit sur l'accréditation (et la clé « statut:<rôle> » des zones par défaut, ex. statut:Bureau)
create or replace function droits.personne_role(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type when 'benevole' then 'Bénévole' when 'comite' then 'Comité' when 'bureau' then 'Bureau' else 'Professionnel' end
$$;

create or replace function droits.benevoles_plafond()
returns int
language sql
immutable
set search_path = ''
as $$
  select 3000
$$;

-- Les tables natives sont-elles la source des accréditations ?
create or replace function droits.equipes_natives()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.equipes_natives_le is not null from public.parametres p limit 1), false)
$$;

-- ===========================================================================
-- 3. Tables
-- ===========================================================================
create table public.equipes (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{0,39}$'),   -- stable : tiré du nom s'il est vide
  nom            text not null check (char_length(btrim(nom)) between 1 and 120),
  couleur        text check (couleur in ('bleu', 'vert', 'orange', 'violet')),        -- vide : neutre
  responsable_id uuid,                                                                 -- une personne (clé ajoutée plus bas)
  canal          text check (char_length(canal) <= 40),                               -- canal radio
  mission        text check (char_length(mission) <= 1000),
  ordre          int not null default 0,
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now(),
  maj_par        text
);

create table public.personnes (
  id              uuid primary key default gen_random_uuid(),
  prenom          text not null check (char_length(btrim(prenom)) between 1 and 80),
  nom             text check (char_length(nom) <= 80),
  type            text not null default 'benevole' check (type in ('benevole', 'comite', 'bureau', 'pro')),
  statut          text not null default 'candidat'
                  check (statut in ('candidat', 'en_attente', 'accepte', 'refuse', 'retire')),
  statut_le       timestamptz not null default now(),          -- dernier changement de statut (rempli par la base)
  statut_par      text check (char_length(statut_par) <= 200),
  equipe_id       uuid references public.equipes (id) on delete set null,
  creneaux        text[] not null default '{}',                -- disponibilités : droits.equipes_creneaux_liste()
  missions        text[] not null default '{}',                -- missions souhaitées : droits.equipes_missions_liste()
  competences     text check (char_length(competences) <= 500),
  experience      boolean,                                     -- déjà bénévole sur un événement
  taille          text check (taille in ('XS', 'S', 'M', 'L', 'XL', 'XXL')),   -- t-shirt, facultatif (rien de promis)
  majeur          boolean,                                     -- 18 ans ou plus le 16 avril 2027 ; vide : non renseigné
  consentement_le timestamptz,                                 -- accord pour l'usage des informations (candidature)
  source          text not null default 'qg' check (source in ('qg', 'candidature', 'reprise')),
  ancien_id       text unique check (char_length(ancien_id) between 1 and 120),   -- profil de l'ancien outil (reprise)
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now(),
  maj_par         text
);
create index personnes_statut on public.personnes (type, statut);
create index personnes_equipe on public.personnes (equipe_id);

alter table public.equipes
  add constraint equipes_responsable_fk foreign key (responsable_id) references public.personnes (id) on delete set null;

create table public.personnes_coordonnees (
  personne_id uuid primary key references public.personnes (id) on delete cascade,
  telephone   text check (char_length(telephone) <= 30),
  email       text check (email = lower(email) and char_length(email) <= 200),
  ville       text check (char_length(ville) <= 80),
  message     text check (char_length(message) <= 1000),      -- le mot du candidat, tel qu'envoyé
  notes       text check (char_length(notes) <= 2000),        -- notes de l'équipe
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create unique index personnes_coordonnees_email on public.personnes_coordonnees (email) where email is not null;

create table public.postes (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null check (char_length(btrim(nom)) between 1 and 160),
  equipe_id  uuid references public.equipes (id) on delete set null,
  espace     text check (espace in ('hall_a', 'hall_b', 'accueil', 'auditorium', 'parvis', 'parking', 'exterieur')),
  jour       text not null check (jour in ('vendredi', 'samedi', 'dimanche')),
  debut      time not null,
  fin        time not null,                                    -- plus tôt que le début : passe minuit
  besoin     int not null default 1 check (besoin between 1 and 200),
  cle        boolean not null default false,                   -- poste clé
  materiel   text check (char_length(materiel) <= 500),
  mission    text check (char_length(mission) <= 1000),
  creneaux   text[] not null default '{}',                     -- calculés par la base (jour, début, fin)
  ordre      int not null default 0,
  ancien_id  text unique check (char_length(ancien_id) between 1 and 120),   -- poste de l'ancien outil (reprise)
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now(),
  maj_par    text,
  check (debut <> fin)
);
create index postes_jour on public.postes (jour, debut);
create index postes_equipe on public.postes (equipe_id);

-- Écriture seulement par equipes_affecter, equipes_retirer, benevole_pointer (et la clé secrète pour la reprise)
create table public.affectations (
  id          uuid primary key default gen_random_uuid(),
  poste_id    uuid not null references public.postes (id) on delete cascade,
  personne_id uuid not null references public.personnes (id) on delete cascade,
  cree_le     timestamptz not null default now(),
  cree_par    text check (char_length(cree_par) <= 200),
  arrive_le   timestamptz,                                     -- pointage du jour J
  arrive_par  text check (char_length(arrive_par) <= 200),
  unique (poste_id, personne_id),
  check ((arrive_le is null) = (arrive_par is null))
);
create index affectations_personne on public.affectations (personne_id);

comment on table public.personnes is 'Équipes : bénévoles, comité, bureau et pros. Coordonnées à part (personnes_coordonnees).';
comment on table public.personnes_coordonnees is 'Coordonnées et notes : rubrique equipes en écriture seulement.';
comment on table public.affectations is 'Une personne sur un poste. Écriture par equipes_affecter, equipes_retirer et benevole_pointer.';

-- ===========================================================================
-- 4. Contrôles (textes nettoyés, listes fermées, ce qui ne se change pas)
-- Écriture directe par l'API = rôle authenticated ou anon. Les fonctions (security definer), la clé secrète
-- et le script de reprise ne passent pas par ces restrictions.
-- ===========================================================================
create or replace function droits.equipes_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_base text;
  v_n    int := 1;
begin
  new.nom := btrim(new.nom);
  new.canal := nullif(btrim(new.canal), '');
  new.mission := nullif(btrim(new.mission), '');
  if tg_op = 'UPDATE' then
    if new.code is distinct from old.code and current_user in ('authenticated', 'anon') then
      raise exception 'Le code d''une équipe ne change pas : les zones d''accréditation s''y rattachent.' using errcode = '42501';
    end if;
  elsif nullif(btrim(new.code), '') is null then
    -- Code tiré du nom, rendu unique : jamais d'identifiant aléatoire
    v_base := left(trim(both '-' from regexp_replace(translate(lower(new.nom), 'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa'),
                                                     '[^a-z0-9]+', '-', 'g')), 36);
    if v_base = '' then v_base := 'equipe'; end if;
    new.code := v_base;
    while exists (select 1 from public.equipes e where e.code = new.code) loop
      v_n := v_n + 1;
      new.code := v_base || '-' || v_n;
    end loop;
  else
    new.code := lower(btrim(new.code));
  end if;
  if new.responsable_id is not null and current_user in ('authenticated', 'anon')
     and (tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id)
     and not exists (select 1 from public.personnes p where p.id = new.responsable_id and droits.personne_active(p.statut)) then
    raise exception 'Le responsable d''une équipe doit être une personne acceptée.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create or replace function droits.personnes_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  new.prenom := btrim(new.prenom);
  new.nom := nullif(btrim(new.nom), '');
  new.competences := nullif(btrim(new.competences), '');
  new.taille := nullif(upper(btrim(new.taille)), '');
  if not (coalesce(new.creneaux, '{}') <@ droits.equipes_creneaux_liste()) then
    raise exception 'Créneau inconnu : vendredi installation, samedi matin, après-midi, soirée ou dimanche démontage.' using errcode = '23514';
  end if;
  if not (coalesce(new.missions, '{}') <@ droits.equipes_missions_liste()) then
    raise exception 'Mission souhaitée inconnue.' using errcode = '23514';
  end if;
  -- Rangés dans l'ordre de la liste, sans doublon
  new.creneaux := array(select c from unnest(droits.equipes_creneaux_liste()) with ordinality as l(c, n) where c = any (new.creneaux) order by n);
  new.missions := array(select c from unnest(droits.equipes_missions_liste()) with ordinality as l(c, n) where c = any (new.missions) order by n);

  if tg_op = 'INSERT' then
    if v_api then
      new.source := 'qg';          -- « candidature » et « reprise » : seulement par la fonction publique ou le script
      new.ancien_id := null;
      -- Statut posé par la base : un bénévole arrive « candidat » (seul benevole_decider l'accepte, après le contrôle
      -- de majorité) ; comité, bureau et pros arrivent « accepte »
      new.statut := case when new.type = 'benevole' then 'candidat' else 'accepte' end;
      -- Consentement (preuve) : la date est celle de l'enregistrement, jamais une date fournie
      new.consentement_le := case when new.consentement_le is not null then now() end;
    end if;
    new.statut_le := now();
    new.statut_par := v_qui;
  else
    if new.statut is distinct from old.statut then
      if v_api then
        raise exception 'Le statut se change par « Accepter », « Mettre en attente », « Refuser » ou « Retirer ».' using errcode = '42501';
      end if;
      new.statut_le := now();
      new.statut_par := v_qui;
    else
      new.statut_le := old.statut_le;
      new.statut_par := old.statut_par;
    end if;
    if v_api then
      new.source := old.source;
      new.ancien_id := old.ancien_id;
      -- Consentement : posé une seule fois, à la date du jour, puis figé (ni réécrit ni effacé)
      new.consentement_le := case when old.consentement_le is not null then old.consentement_le
                                  when new.consentement_le is not null then now() end;
      -- Changement de type ou de majorité, contrôlé quel que soit le statut : il ne change jamais le statut (refus plus
      -- haut), donc ne donne ni badge, ni zones, ni poste à une personne qui n'est pas acceptée (droits.personne_active).
      -- Une personne acceptée qui est ou devient bénévole a toujours sa majorité confirmée.
      if new.type = 'benevole' and new.statut = 'accepte' and new.majeur is not true
         and (new.type is distinct from old.type or new.majeur is distinct from old.majeur) then
        raise exception 'Majorité non confirmée : un bénévole accepté doit avoir 18 ans ou plus le 16 avril 2027. Mettez-le d''abord en attente.'
          using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Coordonnées, premier contrôle (droits de la personne connectée, pas de security definer) : sans la rubrique equipes
-- en écriture, refus avant toute recherche. Postgres applique la règle RLS WITH CHECK après les déclencheurs BEFORE :
-- sans ce contrôle, la recherche d'unicité de l'adresse (ci-dessous, security definer) dirait à n'importe quel compte
-- connecté si une adresse appartient déjà à une personne.
create or replace function droits.personnes_coordonnees_acces()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not droits.peut('equipes', 'ecriture') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Coordonnées, second contrôle : téléphone et e-mail contrôlés, une adresse pour une seule personne
create or replace function droits.personnes_coordonnees_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if tg_op = 'UPDATE' and new.personne_id <> old.personne_id then
    raise exception 'Des coordonnées ne changent pas de personne.' using errcode = '42501';
  end if;
  new.telephone := nullif(btrim(new.telephone), '');
  if new.telephone is not null
     and (new.telephone !~ '^[0-9 +().-]{6,30}$' or char_length(regexp_replace(new.telephone, '[^0-9]', '', 'g')) < 6) then
    raise exception 'Numéro de téléphone invalide.' using errcode = '23514';
  end if;
  if nullif(btrim(new.email), '') is null then
    new.email := null;
  else
    v_email := prive.email_normalise(new.email);
    if v_email is null then
      raise exception 'Adresse e-mail invalide.' using errcode = '23514';
    end if;
    new.email := v_email;
    if exists (select 1 from public.personnes_coordonnees c where c.email = v_email and c.personne_id <> new.personne_id) then
      raise exception 'Cette adresse e-mail est déjà celle d''une autre personne.' using errcode = '23505';
    end if;
  end if;
  new.ville := nullif(btrim(new.ville), '');
  new.message := nullif(btrim(new.message), '');
  new.notes := nullif(btrim(new.notes), '');
  return new;
end;
$$;

create or replace function droits.postes_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_n       int;
  v_conflit record;
begin
  new.nom := btrim(new.nom);
  new.materiel := nullif(btrim(new.materiel), '');
  new.mission := nullif(btrim(new.mission), '');
  new.debut := make_time(extract(hour from new.debut)::int, extract(minute from new.debut)::int, 0);
  new.fin := make_time(extract(hour from new.fin)::int, extract(minute from new.fin)::int, 0);
  if new.debut = new.fin then
    raise exception 'L''heure de fin du poste est la même que celle du début.' using errcode = '23514';
  end if;
  new.creneaux := droits.equipes_creneaux(new.jour, new.debut, new.fin);
  if tg_op = 'INSERT' then
    if current_user in ('authenticated', 'anon') then new.ancien_id := null; end if;
  else
    if current_user in ('authenticated', 'anon') then new.ancien_id := old.ancien_id; end if;
    if new.besoin < old.besoin then
      select count(*) into v_n from public.affectations a where a.poste_id = new.id;
      if v_n > new.besoin then
        raise exception 'Ce poste a déjà % personnes : retirez-en avant de baisser le besoin à %.', v_n, new.besoin using errcode = '23514';
      end if;
    end if;
    -- Nouvel horaire : aucune personne placée ne doit se retrouver sur deux postes au même moment (même règle que
    -- equipes_affecter)
    if (new.jour, new.debut, new.fin) is distinct from (old.jour, old.debut, old.fin) then
      select concat_ws(' ', pe.prenom, pe.nom) as qui, po.nom, po.jour, po.debut, po.fin into v_conflit
        from public.affectations a
        join public.affectations b on b.personne_id = a.personne_id and b.poste_id <> a.poste_id
        join public.postes po on po.id = b.poste_id
        join public.personnes pe on pe.id = a.personne_id
       where a.poste_id = new.id
         and droits.equipes_plage(po.jour, po.debut, po.fin) && droits.equipes_plage(new.jour, new.debut, new.fin)
       order by po.jour, po.debut
       limit 1;
      if found then
        raise exception '% est aussi sur « % » à ce moment-là (%, % à %) : retirez cette personne d''un des deux postes avant de changer l''horaire.',
          v_conflit.qui, v_conflit.nom, v_conflit.jour, to_char(v_conflit.debut, 'HH24:MI'), to_char(v_conflit.fin, 'HH24:MI')
          using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- La bascule vers les tables natives ne se fait ni ne se défait par l'API, admin complet compris : seule la reprise
-- (clé secrète, ou la première personne écrite avec la source « reprise ») la pose. Posée trop tôt, elle ferait perdre
-- aux profils de l'ancien outil leurs accréditations (zones choisies à la main comprises).
create or replace function droits.parametres_equipes_natives()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if old.equipes_natives_le is null and new.equipes_natives_le is not null then
      raise exception 'La bascule vers les tables Équipes se fait seulement par la reprise de l''ancien outil.' using errcode = '42501';
    end if;
    new.equipes_natives_le := old.equipes_natives_le;
  end if;
  return new;
end;
$$;

-- Après l'ajout d'une personne hors candidature.
-- Reprise (source « reprise », clé secrète seulement) : les tables natives deviennent la source des accréditations, dans
-- la même instruction ; une personne reprise avec son ancien identifiant reprend son accréditation telle quelle (même
-- ligne : zones choisies à la main et pointage gardés) au lieu d'en recevoir une nouvelle.
-- Ajout dans le QG (source « qg ») avant la reprise : refusé. Sinon la personne n'aurait aucune accréditation, et une
-- bascule anticipée ferait perdre aux profils de l'ancien outil leurs zones choisies à la main.
create or replace function droits.personnes_apres_ajout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avant text := current_setting('flore.accreditations_synchro', true);
begin
  if new.source = 'reprise' then
    if new.ancien_id is not null then
      perform set_config('flore.accreditations_synchro', 'on', true);
      update public.accreditations a
         set source_id = new.id::text, source_cle = 'personne'
       where a.source = 'equipes' and a.source_cle = 'profil' and a.source_id = new.ancien_id;
      perform set_config('flore.accreditations_synchro', coalesce(nullif(v_avant, ''), 'off'), true);
    end if;
    update public.parametres set equipes_natives_le = now() where equipes_natives_le is null;
  elsif not droits.equipes_natives() then
    raise exception 'L''ancien outil Équipes n''est pas encore repris : les personnes s''ajoutent ici après la reprise.';
  end if;
  return null;
end;
$$;

-- Ouvrir ou fermer les candidatures donne ou retire à anon le droit d'appeler benevole_candidater : fermées,
-- rien n'est ouvert aux visiteurs anonymes (scripts/verifier-anon.sql reste vide).
create or replace function droits.benevoles_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.benevoles_candidatures_ouvertes then
    grant execute on function public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text) to anon;
  else
    revoke execute on function public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text) from anon;
  end if;
  return null;
end;
$$;

-- Journal : qui, quoi, quand ; jamais une coordonnée, un nom ni une compétence en clair (seulement « (modifié) »)
create or replace function droits.equipes_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_new   jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_ligne jsonb := coalesce(v_new, v_old);
  v_prive text[] := case tg_table_name
                      when 'personnes' then array['prenom', 'nom', 'competences', 'taille']
                      when 'personnes_coordonnees' then array['telephone', 'email', 'ville', 'message', 'notes']
                      else '{}'::text[] end;
  v_det   jsonb;
  v_modif jsonb;
begin
  v_det := jsonb_strip_nulls(jsonb_build_object(
             'id', v_ligne -> 'id', 'personne_id', v_ligne -> 'personne_id', 'poste_id', v_ligne -> 'poste_id',
             'code', v_ligne -> 'code',
             'nom', case when tg_table_name in ('equipes', 'postes') then v_ligne -> 'nom' end));
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, case when n.cle = any (v_prive) then '"(modifié)"'::jsonb else n.valeur end)
      into v_modif
      from jsonb_each(v_new) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'statut_le', 'statut_par')
       and (v_old -> n.cle) is distinct from n.valeur;
    if v_modif is null then return null; end if;
    v_det := v_det || v_modif;
  elsif tg_table_name = 'personnes' then
    v_det := v_det || jsonb_strip_nulls(jsonb_build_object('type', v_ligne -> 'type', 'statut', v_ligne -> 'statut',
                                                            'source', v_ligne -> 'source'));
  elsif tg_table_name in ('equipes', 'postes') and tg_op = 'INSERT' then
    v_det := v_det || (v_ligne - 'cree_le' - 'maj_le' - 'maj_par' - 'creneaux');
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_det);
  return null;
end;
$$;

-- Ordre des déclencheurs : contrôle (a…), puis auteur et date (socle_avant), puis journal et accréditations
create trigger equipes_a_controler before insert or update on public.equipes
  for each row execute function droits.equipes_controler();
create trigger personnes_a_controler before insert or update on public.personnes
  for each row execute function droits.personnes_controler();
-- Même table, même moment : les déclencheurs passent dans l'ordre de leur nom (a_acces avant a_controler)
create trigger personnes_coordonnees_a_acces before insert or update on public.personnes_coordonnees
  for each row execute function droits.personnes_coordonnees_acces();
create trigger personnes_coordonnees_a_controler before insert or update on public.personnes_coordonnees
  for each row execute function droits.personnes_coordonnees_controler();
create trigger postes_a_controler before insert or update on public.postes
  for each row execute function droits.postes_controler();

create trigger equipes_avant before insert or update on public.equipes
  for each row execute function droits.socle_avant();
create trigger personnes_avant before insert or update on public.personnes
  for each row execute function droits.socle_avant();
create trigger personnes_coordonnees_avant before insert or update on public.personnes_coordonnees
  for each row execute function droits.socle_avant();
create trigger postes_avant before insert or update on public.postes
  for each row execute function droits.socle_avant();

create trigger equipes_journal after insert or update or delete on public.equipes
  for each row execute function droits.equipes_journal();
create trigger personnes_journal after insert or update or delete on public.personnes
  for each row execute function droits.equipes_journal();
create trigger personnes_coordonnees_journal after insert or update or delete on public.personnes_coordonnees
  for each row execute function droits.equipes_journal();
create trigger postes_journal after insert or update or delete on public.postes
  for each row execute function droits.equipes_journal();
create trigger affectations_journal after insert or update or delete on public.affectations
  for each row execute function droits.equipes_journal();

create trigger personnes_apres_ajout after insert on public.personnes
  for each row when (new.source <> 'candidature') execute function droits.personnes_apres_ajout();

create trigger parametres_equipes_natives before update on public.parametres
  for each row execute function droits.parametres_equipes_natives();
create trigger parametres_benevoles_interrupteur after update of benevoles_candidatures_ouvertes on public.parametres
  for each row when (old.benevoles_candidatures_ouvertes is distinct from new.benevoles_candidatures_ouvertes)
  execute function droits.benevoles_interrupteur();

-- ===========================================================================
-- 5. Accréditations : la source « equipes » lit les tables natives (après la bascule)
-- Les branches Artistes et Exposants sont reprises sans changement de 20261211004000_invitations_accreditations.
-- ===========================================================================
create or replace function droits.accreditations_voulues(p_source text)
returns table (source text, source_id text, source_cle text, type text, nom text, structure text, role text, zones text[])
language sql
stable
security definer
set search_path = ''
as $$
  -- Artistes confirmés : l'artiste, puis chaque accompagnant nommé (onglet Artistes, logistique)
  select 'artistes', a.id::text, 'artiste', 'artiste', left(btrim(a.nom), 160), null::text, 'Artiste',
         droits.accreditations_zones(array['type:artiste'])
    from public.artistes a
   where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
  union all
  select distinct on (x.artiste_id, x.cle) 'artistes', x.artiste_id::text, x.cle, 'artiste', x.nom, x.artiste, x.role,
         droits.accreditations_zones(array['accompagnant:' || x.zone])
    from (select a.id artiste_id, left(btrim(a.nom), 200) artiste,
                 'accompagnant:' || left(lower(btrim(p.v ->> 'nom')), 160) cle,
                 left(btrim(p.v ->> 'nom'), 160) nom,
                 left(nullif(btrim(p.v ->> 'role'), ''), 120) role,
                 case when p.v ->> 'zone' in ('loges', 'backstage', 'scene') then p.v ->> 'zone' else 'loges' end zone
            from public.artistes a
            join public.artistes_logistique l on l.artiste_id = a.id
           cross join lateral jsonb_array_elements(l.accompagnants_liste) as p(v)
           where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
             and jsonb_typeof(p.v) = 'object' and nullif(btrim(p.v ->> 'nom'), '') is not null) x
  union all
  -- Équipes, tables natives (après la bascule) : les personnes acceptées seulement, quel que soit leur type.
  -- Zones : type, rôle (statut:Bureau…), équipe de la personne et équipe de chacun de ses postes (codes stables).
  select 'equipes', pn.id::text, 'personne', pn.acc_type, pn.nom_complet, left(e.nom, 200), pn.role,
         droits.accreditations_zones(array['type:' || pn.acc_type, 'statut:' || pn.role, 'equipe:' || coalesce(e.code, '')]
           || array(select 'equipe:' || pe.code
                      from public.affectations af
                      join public.postes po on po.id = af.poste_id
                      join public.equipes pe on pe.id = po.equipe_id
                     where af.personne_id = pn.id))
    from (select x.id, x.equipe_id,
                 case when x.type = 'benevole' then 'benevole' else 'equipe' end acc_type,
                 left(btrim(concat_ws(' ', x.prenom, x.nom)), 160) nom_complet,
                 droits.personne_role(x.type) role
            from public.personnes x
           where p_source = 'equipes' and droits.equipes_natives() and droits.personne_active(x.statut)) pn
    left join public.equipes e on e.id = pn.equipe_id
  union all
  -- Équipes, ancien outil (outils_docs), tant que la reprise n'a pas eu lieu : chaque profil, zones selon son statut,
  -- son équipe et ses postes
  select 'equipes', pr.doc_id, 'profil', pr.type, pr.nom, left(e.donnees ->> 'nom', 200), pr.statut,
         droits.accreditations_zones(array['type:' || pr.type, 'statut:' || coalesce(pr.statut, ''), 'equipe:' || coalesce(pr.equipe, '')]
           || array(select 'equipe:' || (po.donnees ->> 'equipeId')
                      from public.outils_docs po
                     where po.outil = 'equipes' and po.chemin = 'postes'
                       and jsonb_typeof(po.donnees -> 'profilIds') = 'array'
                       and po.donnees -> 'profilIds' ? pr.doc_id))
    from (select d.doc_id,
                 case when btrim(d.donnees ->> 'statut') ilike 'b_n_vole' then 'benevole' else 'equipe' end type,
                 left(btrim(concat_ws(' ', nullif(btrim(d.donnees ->> 'prenom'), ''), nullif(btrim(d.donnees ->> 'nom'), ''))), 160) nom,
                 left(nullif(btrim(d.donnees ->> 'statut'), ''), 120) statut,
                 nullif(d.donnees ->> 'equipeId', '') equipe
            from public.outils_docs d
           where p_source = 'equipes' and not droits.equipes_natives() and d.outil = 'equipes' and d.chemin = 'profils') pr
    left join public.outils_docs e on e.outil = 'equipes' and e.chemin = 'equipes' and e.doc_id = pr.equipe
   where pr.nom <> ''
  union all
  -- Exposants dont l'emplacement est payé (place confirmée) : une accréditation par personne déclarée sur le stand
  select distinct on (x.exposant_id, x.cle) 'exposants', x.exposant_id::text, x.cle, 'exposant', x.nom, x.structure, x.role,
         droits.accreditations_zones(array['type:exposant'])
    from (select e.id exposant_id,
                 'personne:' || left(lower(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), '')))), 160) cle,
                 left(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), ''))), 160) nom,
                 left(coalesce(nullif(btrim(e.nom_affiche), ''), nullif(btrim(e.raison_sociale), ''), e.slug), 200) structure,
                 case when nullif(btrim(e.numero_emplacement), '') is not null then left('Stand ' || btrim(e.numero_emplacement), 120) else 'Exposant' end role
            from public.exposants e
           cross join lateral jsonb_array_elements(case when jsonb_typeof(e.equipe) = 'array' then e.equipe else '[]'::jsonb end) as p(v)
           where p_source = 'exposants' and e.facture_ticket = 'payee' and e.type_contact = 'exposant'
             and e.etape not in ('refuse', 'desiste') and jsonb_typeof(p.v) = 'object') x
   where x.nom <> ''
$$;

-- Les tables natives ont changé : les accréditations de la source « equipes » suivent (une erreur ne bloque jamais).
-- Déclencheurs par instruction : une seule mise à jour pour un ajout de plusieurs lignes.
create trigger personnes_accreditations after insert or update of prenom, nom, type, statut, equipe_id or delete on public.personnes
  for each statement execute function droits.accreditations_suivre('equipes');
create trigger equipes_accreditations after insert or update of nom, code or delete on public.equipes
  for each statement execute function droits.accreditations_suivre('equipes');
create trigger postes_accreditations after update of equipe_id or delete on public.postes
  for each statement execute function droits.accreditations_suivre('equipes');
create trigger affectations_accreditations after insert or update of poste_id, personne_id or delete on public.affectations
  for each statement execute function droits.accreditations_suivre('equipes');

-- ===========================================================================
-- 6. Qui peut quoi (RLS) : la base décide, pas l'écran
-- ===========================================================================
alter table public.equipes               enable row level security;
alter table public.personnes             enable row level security;
alter table public.personnes_coordonnees enable row level security;
alter table public.postes                enable row level security;
alter table public.affectations          enable row level security;

create policy equipes_lecture on public.equipes for select to authenticated
  using ((select public.peut('equipes', 'lecture')));
create policy equipes_ajout on public.equipes for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy equipes_modif on public.equipes for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy equipes_suppr on public.equipes for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));

create policy personnes_lecture on public.personnes for select to authenticated
  using ((select public.peut('equipes', 'lecture')));
create policy personnes_ajout on public.personnes for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_modif on public.personnes for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_suppr on public.personnes for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));

-- Coordonnées : l'écriture de la rubrique, pour lire comme pour écrire
create policy personnes_coordonnees_lecture on public.personnes_coordonnees for select to authenticated
  using ((select public.peut('equipes', 'ecriture')));
create policy personnes_coordonnees_ajout on public.personnes_coordonnees for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_coordonnees_modif on public.personnes_coordonnees for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_coordonnees_suppr on public.personnes_coordonnees for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));

create policy postes_lecture on public.postes for select to authenticated
  using ((select public.peut('equipes', 'lecture')));
create policy postes_ajout on public.postes for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy postes_modif on public.postes for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy postes_suppr on public.postes for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));

-- Affectations : lecture par la rubrique ; écriture par les fonctions seulement (aucun droit d'écriture directe)
create policy affectations_lecture on public.affectations for select to authenticated
  using ((select public.peut('equipes', 'lecture')));

-- Journal : l'historique des équipes et des personnes n'est lu que par l'admin complet
create policy journal_equipes_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet())
         or coalesce(section, '') not in ('equipes', 'personnes', 'personnes_coordonnees', 'postes', 'affectations'));

-- ===========================================================================
-- 7. Fonctions
-- ===========================================================================
-- Écriture de la rubrique equipes, ou refus
create or replace function droits.equipes_ecrire()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not droits.peut('equipes', 'ecriture') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce(public.email_connecte(), 'claude');
end;
$$;

-- Décider et placer : seulement après la reprise. Avant, une personne acceptée et placée n'aurait aucune accréditation
-- (l'ancien outil reste la source), et l'ordre des opérations est tenu par la base, pas par l'écran.
create or replace function droits.equipes_apres_reprise()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not droits.equipes_natives() then
    raise exception 'L''ancien outil Équipes n''est pas encore repris : accepter, refuser et placer des personnes se fait ici après la reprise.'
      using errcode = '55000';
  end if;
end;
$$;

-- Candidature publique (page /benevoles/). Réponse : { ok, message }. Erreurs (HTTP 400 par l'API) : champ à corriger
-- (22023), candidatures fermées (P0001). Champ piège rempli, plafond atteint ou adresse déjà connue : même réponse que le succès, rien n'est
-- enregistré (un robot n'apprend rien). Aucun e-mail n'est envoyé : le retour au candidat part à la main de contact@.
create or replace function public.benevole_candidater(
  p_prenom       text,
  p_nom          text,
  p_email        text,
  p_telephone    text,
  p_creneaux     text[],
  p_majeur       boolean,
  p_consentement boolean,
  p_missions     text[]  default '{}',
  p_experience   boolean default null,
  p_ville        text    default null,
  p_message      text    default null,
  p_piege        text    default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merci  constant jsonb := jsonb_build_object('ok', true, 'message', 'Merci, votre candidature est bien enregistrée.');
  v_prenom text := btrim(coalesce(p_prenom, ''));
  v_nom    text := btrim(coalesce(p_nom, ''));
  v_email  text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_tel    text := btrim(coalesce(p_telephone, ''));
  v_ville  text := nullif(btrim(coalesce(p_ville, '')), '');
  v_mot    text := nullif(btrim(coalesce(p_message, '')), '');
  v_id     uuid;
  -- Caractères invisibles ou qui changent le sens d'écriture (espaces sans largeur, marques et forçages de direction,
  -- isolats, indicateur d'ordre des octets) : ils fausseraient l'affichage d'un nom sur une liste ou un badge
  -- (liste élargie après relecture : contrôles C1, trait d'union conditionnel, remplissages Hangul, séparateurs de ligne,
  -- sélecteurs de variante, étiquettes, caractères de mise en forme)
  v_invisibles constant text := '[\u0080-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u2028-\u202E'
                               || '\u2060-\u206F\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U0001D173-\U0001D17A\U000E0000-\U000E007F]';
  -- Créneaux proposés par la page : jamais le démontage du dimanche
  v_creneaux   constant text[] := array_remove(droits.equipes_creneaux_liste(), 'dim_demontage');
begin
  if not coalesce((select p.benevoles_candidatures_ouvertes from public.parametres p limit 1), false) then
    raise exception 'Les candidatures ouvriront bientôt.';
  end if;
  -- Champ piège, invisible sur la page : rempli, c'est un robot
  if nullif(btrim(coalesce(p_piege, '')), '') is not null then
    return v_merci;
  end if;

  -- Textes libres venus d'un visiteur anonyme : jamais de balise ni de caractère de contrôle. L'écran Équipes échappe
  -- quand même chaque champ à l'affichage (la base ne remplace pas cet échappement).
  if v_prenom = '' then raise exception 'Indiquez votre prénom.' using errcode = '22023'; end if;
  if char_length(v_prenom) > 80 or v_prenom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_prenom ~ v_invisibles then
    raise exception 'Vérifiez votre prénom.' using errcode = '22023';
  end if;
  if v_nom = '' then raise exception 'Indiquez votre nom.' using errcode = '22023'; end if;
  if char_length(v_nom) > 80 or v_nom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_nom ~ v_invisibles then
    raise exception 'Vérifiez votre nom.' using errcode = '22023';
  end if;
  if v_email is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  if v_tel !~ '^[0-9 +().-]{9,30}$' or char_length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 9 then
    raise exception 'Indiquez un numéro de téléphone valide.' using errcode = '22023';
  end if;
  if p_creneaux is null or cardinality(p_creneaux) = 0 then
    raise exception 'Choisissez au moins une disponibilité.' using errcode = '22023';
  end if;
  if cardinality(p_creneaux) > 10 or not (p_creneaux <@ v_creneaux) then
    raise exception 'Disponibilité inconnue.' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_missions, '{}')) > 10 or not (coalesce(p_missions, '{}') <@ droits.equipes_missions_liste()) then
    raise exception 'Mission inconnue.' using errcode = '22023';
  end if;
  if char_length(v_ville) > 80 then raise exception 'Ville : 80 caractères au plus.' using errcode = '22023'; end if;
  if v_ville ~ '[<>@/\\{}:;="&\x01-\x1f\x7f]' or v_ville ~ v_invisibles then
    raise exception 'Vérifiez votre ville.' using errcode = '22023';
  end if;
  if char_length(v_mot) > 1000 then raise exception 'Votre message : 1 000 caractères au plus.' using errcode = '22023'; end if;
  if v_mot ~ '[<>]' then
    raise exception 'Votre message ne peut pas contenir les signes < et >.' using errcode = '22023';
  end if;
  -- Retours à la ligne et tabulations gardés, tout autre caractère de contrôle retiré
  v_mot := nullif(btrim(regexp_replace(v_mot, '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
  if p_majeur is not true then
    raise exception 'Il faut avoir 18 ans ou plus le 16 avril 2027 pour être bénévole.' using errcode = '22023';
  end if;
  if p_consentement is not true then
    raise exception 'Votre accord est nécessaire pour enregistrer votre candidature.' using errcode = '22023';
  end if;

  -- Plafond (protection contre un envoi en masse) : réponse neutre, rien d'enregistré
  if (select count(*) from public.personnes x where x.source = 'candidature') >= droits.benevoles_plafond() then
    return v_merci;
  end if;

  -- Adresse déjà connue : aucune recherche préalable. Le même travail est fait que pour une adresse nouvelle (la personne
  -- est écrite, avec son journal et le recalcul des accréditations), puis le contrôle d'unicité de l'adresse annule tout
  -- (bloc à part) : même réponse, temps de réponse comparable, rien ne dit que l'adresse existe.
  perform set_config('flore.qui', 'candidature', true);
  begin
    insert into public.personnes (prenom, nom, type, statut, creneaux, missions, experience, majeur, consentement_le, source)
    values (v_prenom, v_nom, 'benevole', 'candidat', p_creneaux, coalesce(p_missions, '{}'), p_experience, true, now(), 'candidature')
    returning id into v_id;
    insert into public.personnes_coordonnees (personne_id, telephone, email, ville, message)
    values (v_id, v_tel, v_email, v_ville, v_mot);
  exception when unique_violation then
    null;   -- adresse déjà connue (ou envoyée deux fois en même temps) : tout le bloc est annulé
  end;
  return v_merci;
end;
$$;

-- Décider d'une personne : candidat, en_attente, accepte, refuse, retire (après la reprise seulement). Une personne qui
-- n'est plus acceptée (quel que soit son type) libère ses postes (sauf ceux déjà pointés) et sa responsabilité d'équipe :
-- personne n'est placé sans accréditation. Rend la conséquence pour l'écran (postes libérés, accréditée, zones).
create or replace function public.benevole_decider(p_personne uuid, p_statut text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text := droits.equipes_ecrire();
  v_p    public.personnes;
  v_aff  int := 0;
  v_resp int := 0;
  v_acc  public.accreditations;
begin
  perform droits.equipes_apres_reprise();
  if p_statut is null or p_statut not in ('candidat', 'en_attente', 'accepte', 'refuse', 'retire') then
    raise exception 'Statut inconnu : candidat, en_attente, accepte, refuse ou retire.' using errcode = '22023';
  end if;
  select * into v_p from public.personnes where id = p_personne for update;
  if not found then
    raise exception 'Personne introuvable.';
  end if;
  if p_statut = 'accepte' and v_p.type = 'benevole' and v_p.majeur is not true then
    raise exception 'Majorité non confirmée : une personne mineure ne peut pas être acceptée comme bénévole.' using errcode = '23514';
  end if;
  perform set_config('flore.qui', v_qui, true);
  if not droits.personne_active(p_statut) then
    delete from public.affectations where personne_id = p_personne and arrive_le is null;
    get diagnostics v_aff = row_count;
    update public.equipes set responsable_id = null where responsable_id = p_personne;
    get diagnostics v_resp = row_count;
  end if;
  update public.personnes set statut = p_statut where id = p_personne returning * into v_p;
  select * into v_acc from public.accreditations a
   where a.source = 'equipes' and a.source_id = p_personne::text and a.source_cle = 'personne' and a.retiree_le is null;
  return jsonb_build_object('id', v_p.id, 'statut', v_p.statut, 'statut_le', v_p.statut_le, 'statut_par', v_p.statut_par,
                            'affectations_retirees', v_aff, 'responsable_retire', v_resp > 0,
                            'accreditee', v_acc.id is not null, 'zones', coalesce(to_jsonb(v_acc.zones), '[]'::jsonb));
end;
$$;

-- Placer une personne sur un poste (après la reprise seulement). Refus : personne pas acceptée (quel que soit son type),
-- refusée ou retirée, poste complet, autre poste au même moment. Déjà sur ce poste : rien ne change (« deja »).
-- « hors_creneaux » : le poste tombe en dehors des disponibilités déclarées (placement accepté, l'écran le signale).
create or replace function public.equipes_affecter(p_poste uuid, p_personne uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := droits.equipes_ecrire();
  v_po      public.postes;
  v_p       public.personnes;
  v_a       public.affectations;
  v_n       int;
  v_deja    boolean := false;
  v_conflit record;
begin
  perform droits.equipes_apres_reprise();
  select * into v_po from public.postes where id = p_poste for update;
  if not found then raise exception 'Poste introuvable.'; end if;
  select * into v_p from public.personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable.'; end if;

  select * into v_a from public.affectations where poste_id = p_poste and personne_id = p_personne;
  if found then
    v_deja := true;
  else
    if v_p.statut in ('refuse', 'retire') then
      raise exception 'Cette personne est refusée ou retirée : elle ne peut pas être placée.' using errcode = '23514';
    end if;
    if not droits.personne_active(v_p.statut) then
      raise exception 'Acceptez d''abord cette candidature.' using errcode = '23514';
    end if;
    select count(*) into v_n from public.affectations where poste_id = p_poste;
    if v_n >= v_po.besoin then
      raise exception 'Poste complet (% sur %) : augmentez le besoin pour ajouter quelqu''un.', v_n, v_po.besoin using errcode = '23514';
    end if;
    select po.nom, po.jour, po.debut, po.fin into v_conflit
      from public.affectations af
      join public.postes po on po.id = af.poste_id
     where af.personne_id = p_personne
       and droits.equipes_plage(po.jour, po.debut, po.fin) && droits.equipes_plage(v_po.jour, v_po.debut, v_po.fin)
     order by po.jour, po.debut
     limit 1;
    if found then
      raise exception 'Cette personne est déjà sur « % » à ce moment-là (%, % à %).',
        v_conflit.nom, v_conflit.jour, to_char(v_conflit.debut, 'HH24:MI'), to_char(v_conflit.fin, 'HH24:MI')
        using errcode = '23514';
    end if;
    perform set_config('flore.qui', v_qui, true);
    insert into public.affectations (poste_id, personne_id, cree_par) values (p_poste, p_personne, v_qui) returning * into v_a;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'cree_le', v_a.cree_le, 'cree_par', v_a.cree_par, 'deja', v_deja,
                            'hors_creneaux', not (v_p.creneaux && v_po.creneaux),
                            'places', (select count(*) from public.affectations x where x.poste_id = p_poste),
                            'besoin', v_po.besoin);
end;
$$;

-- Retirer une personne d'un poste
create or replace function public.equipes_retirer(p_affectation uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.equipes_ecrire();
  v_a   public.affectations;
begin
  perform set_config('flore.qui', v_qui, true);
  delete from public.affectations where id = p_affectation returning * into v_a;
  if not found then raise exception 'Affectation introuvable.'; end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id);
end;
$$;

-- Pointer l'arrivée sur un poste (p_arrive vrai) ou l'annuler (faux). L'accréditation liée (onglet Invitations) est
-- marquée arrivée à la même heure si elle ne l'était pas ; l'annulation ne la défait que si c'est ce pointage qui l'avait
-- marquée et qu'aucun autre poste de la personne n'est pointé. Pas de double saisie avec le mode accueil.
create or replace function public.benevole_pointer(p_affectation uuid, p_arrive boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := droits.equipes_ecrire();
  v_a     public.affectations;
  v_avant timestamptz;
  v_acc   int := 0;
begin
  select * into v_a from public.affectations where id = p_affectation for update;
  if not found then raise exception 'Affectation introuvable.'; end if;
  v_avant := v_a.arrive_le;
  perform set_config('flore.qui', v_qui, true);
  if coalesce(p_arrive, true) then
    if v_a.arrive_le is null then
      update public.affectations set arrive_le = now(), arrive_par = v_qui where id = p_affectation returning * into v_a;
    end if;
    update public.accreditations
       set arrive_le = v_a.arrive_le
     where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le is null;
    get diagnostics v_acc = row_count;
  elsif v_a.arrive_le is not null then
    update public.affectations set arrive_le = null, arrive_par = null where id = p_affectation returning * into v_a;
    update public.accreditations
       set arrive_le = null
     where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le = v_avant
       and not exists (select 1 from public.affectations x where x.personne_id = v_a.personne_id and x.arrive_le is not null);
    get diagnostics v_acc = row_count;
    -- Une personne refusée ou retirée gardait son poste parce qu'elle était déjà pointée : pointage annulé, le poste est libéré
    if not droits.personne_active((select p.statut from public.personnes p where p.id = v_a.personne_id)) then
      delete from public.affectations where id = p_affectation;
    end if;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'arrive_le', v_a.arrive_le, 'arrive_par', v_a.arrive_par, 'accreditation_modifiee', v_acc > 0);
end;
$$;

-- L'état de l'onglet : candidatures ouvertes ou non, bascule faite, nombre à traiter, plafond
create or replace function public.equipes_etat()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nb int;
begin
  if not droits.peut('equipes', 'lecture') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select count(*) into v_nb from public.personnes x where x.source = 'candidature';
  return (select jsonb_build_object(
                   'candidatures_ouvertes', p.benevoles_candidatures_ouvertes,
                   'source_native_depuis', p.equipes_natives_le,
                   'candidatures', v_nb,
                   'a_traiter', (select count(*) from public.personnes x where x.type = 'benevole' and x.statut = 'candidat'),
                   'en_attente', (select count(*) from public.personnes x where x.type = 'benevole' and x.statut = 'en_attente'),
                   'plafond', droits.benevoles_plafond(),
                   'plafond_atteint', v_nb >= droits.benevoles_plafond())
            from public.parametres p limit 1);
end;
$$;

-- ===========================================================================
-- 8. Droits explicites, temps réel
-- anon : seulement benevole_candidater, et seulement quand les candidatures sont ouvertes (droits.benevoles_interrupteur).
-- ===========================================================================
revoke execute on function
  droits.equipes_creneaux_liste(), droits.equipes_missions_liste(), droits.equipes_creneaux(text, time, time),
  droits.equipes_plage(text, time, time), droits.personne_active(text), droits.personne_role(text),
  droits.benevoles_plafond(), droits.equipes_natives(),
  droits.equipes_controler(), droits.personnes_controler(), droits.personnes_coordonnees_acces(),
  droits.personnes_coordonnees_controler(), droits.postes_controler(),
  droits.parametres_equipes_natives(), droits.personnes_apres_ajout(), droits.benevoles_interrupteur(), droits.equipes_journal(),
  droits.equipes_ecrire(), droits.equipes_apres_reprise(),
  public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text),
  public.benevole_decider(uuid, text), public.equipes_affecter(uuid, uuid), public.equipes_retirer(uuid),
  public.benevole_pointer(uuid, boolean), public.equipes_etat()
  from public, anon;
-- Calcul interne (lit parametres) et déclencheurs : jamais appelés directement par un compte connecté
revoke execute on function droits.equipes_natives(), droits.personnes_coordonnees_controler(), droits.personnes_apres_ajout(),
  droits.benevoles_interrupteur(), droits.equipes_journal(), droits.equipes_ecrire(), droits.equipes_apres_reprise() from authenticated;
-- Listes et calculs purs : lus par les contrôles qui s'exécutent avec les droits de la personne connectée
grant execute on function droits.equipes_creneaux_liste(), droits.equipes_missions_liste(), droits.equipes_creneaux(text, time, time),
  droits.equipes_plage(text, time, time), droits.personne_active(text), droits.personne_role(text),
  droits.benevoles_plafond() to authenticated;
grant execute on function
  public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text),
  public.benevole_decider(uuid, text), public.equipes_affecter(uuid, uuid), public.equipes_retirer(uuid),
  public.benevole_pointer(uuid, boolean), public.equipes_etat()
  to authenticated, service_role;
grant execute on function droits.equipes_natives() to service_role;

grant select, insert, update, delete on public.equipes, public.personnes, public.personnes_coordonnees, public.postes to authenticated;
grant select on public.affectations to authenticated;
grant all on public.equipes, public.personnes, public.personnes_coordonnees, public.postes, public.affectations to service_role;

alter publication supabase_realtime add table public.equipes, public.personnes, public.postes, public.affectations;

-- ======================================================================
-- 20261212020000_verrous_exposants_profil.sql
-- ======================================================================
-- FLORE 2027 · QG · Verrous exposants et profil de la personne connectée (12/12/2026)
-- Chantier « optimisation totale » du QG. Pourquoi : deux règles de Morgan n'existaient que dans l'écran du QG,
-- et un clic suffisait à les contourner (audit du 11/12 : lien « Ouvrir l'accès » en 1 clic pour le comité,
-- interrupteur « Fiche sur le site FLORE » actif dans « Voir comme l'exposant »). La règle passe dans la base.
--
--   parametres.ouverture_exposants   faux par défaut : feu vert de Morgan pour ouvrir les espaces exposants.
--                                    Tant qu'il est faux, la base refuse de passer exposants.acces_ouvert à vrai
--                                    (création comprise), pour tout le monde (admin complet, comité, clé secrète),
--                                    sauf pour une fiche de test. Aucun accès déjà ouvert n'est fermé.
--                                    Seul l'admin complet le change : ouverture_exposants_regler(oui ou non), qui
--                                    renvoie une erreur claire aux autres (la mise à jour directe de la table,
--                                    filtrée par la règle parametres_modif_admin, ne changerait aucune ligne sans
--                                    rien dire). Chaque changement est au journal (parametres_journal).
--   exposants.fiche_test             la fiche de test (en production : test-expo, marquée ici). Avant : le slug
--                                    suffisait, et le comité, qui peut renommer une fiche, ouvrait une vraie fiche
--                                    en la renommant « test-… » (relecture du 11/12). Désormais seul l'admin complet
--                                    (ou la clé secrète) marque ou démarque une fiche de test ; le slug ne compte plus.
--                                    Avant le feu vert, sur une fiche de test, seul l'admin complet ajoute une adresse
--                                    de connexion (écran Adresses de connexion comme « Ajouter un collègue » côté
--                                    exposant), sauf adresse fictive (.invalid, .test, .example, .localhost) ou de
--                                    FLORE (@flore-festival.fr) : aucune vraie adresse d'exposant ne s'y connecte.
--   fiche_publique_publier(id)       refuse une fiche qui n'est pas prête : nom affiché manquant, emplacement non payé
--                                    (facture_ticket <> 'payee'), document reçu non vérifié ou à refaire, aucun
--                                    produit, produits non vérifiés (produits_verifies_le vide), structure refusée
--                                    ou désistée. Le message liste tout ce qui manque ; la mise à jour d'une fiche
--                                    déjà en ligne suit la même règle (la version publiée reste en ligne).
--                                    fiche_publique_retirer(id) reste toujours possible. Les pièces obligatoires et
--                                    le formulaire restent contrôlés par l'écran (leur liste n'est pas en base).
--   mon_profil()                     e-mail, nom, fonction et admin complet (oui ou non) de la personne connectée,
--                                    pour le bloc utilisateur du QG (au lieu de « Comité » pour tous).
--   admins                           lisible par l'admin complet seulement (avant : toute personne qui lit les
--                                    exposants voyait e-mail, nom et rôle des admins). Les fonctions qui lisent
--                                    admins sont toutes SECURITY DEFINER : elles ne changent pas.
--
-- Aucun e-mail n'est envoyé par cette migration. Rien pour anon. Aucune donnée réelle (dépôt public).

-- ===========================================================================
-- 1. Feu vert d'ouverture des espaces exposants
-- ===========================================================================
alter table public.parametres
  add column if not exists ouverture_exposants boolean not null default false;

comment on column public.parametres.ouverture_exposants is
  'Feu vert de Morgan pour ouvrir les espaces exposants. Faux : la base refuse acces_ouvert = vrai, sauf fiches de test (exposants.fiche_test). Ne ferme aucun accès déjà ouvert. Réglé par l''admin complet seulement (ouverture_exposants_regler).';

alter table public.exposants
  add column if not exists fiche_test boolean not null default false;

comment on column public.exposants.fiche_test is
  'Fiche de test : s''ouvre avant le feu vert de Morgan. Marquée ou démarquée par l''admin complet (ou la clé secrète) seulement. Avant le feu vert, seul l''admin complet y ajoute une adresse de connexion réelle.';

-- La fiche de test de production (seule fiche ouverte au 11/12/2026). Avant les déclencheurs ci-dessous.
update public.exposants set fiche_test = true where slug = 'test-expo' and not fiche_test;

-- Admin complet, ou clé secrète et SQL direct (aucun compte connecté, ni anon ni authenticated)
create or replace function prive.admin_complet_ou_cle()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_admin_complet()
      or (public.email_connecte() is null and coalesce(auth.jwt() ->> 'role', '') not in ('anon', 'authenticated'))
$$;

-- Adresse qui ne peut pas être celle d'un exposant : domaine réservé aux essais (RFC 2606) ou domaine de FLORE
create or replace function prive.email_fictif_ou_flore(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(btrim(p_email)) ~ '^[^@]+@([^@]*\.)?(invalid|test|example|localhost)$'
                  or lower(btrim(p_email)) ~ '^[^@]+@flore-festival\.fr$', false)
$$;

create or replace function prive.exposants_ouverture_verrou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- a. Fiche de test : marquée ou démarquée par l'admin complet (ou la clé secrète) seulement, à toute date
  if ((tg_op = 'INSERT' and new.fiche_test) or (tg_op = 'UPDATE' and new.fiche_test is distinct from old.fiche_test))
     and not prive.admin_complet_ou_cle() then
    raise exception 'Seul l''admin complet marque ou démarque une fiche de test.' using errcode = '42501';
  end if;

  if coalesce((select p.ouverture_exposants from public.parametres p where p.id), false) then
    return new;
  end if;

  -- b. Avant le feu vert, aucune vraie fiche ne s'ouvre : création ouverte, fermé vers ouvert,
  --    ou fiche de test ouverte qui redevient une vraie fiche
  if new.acces_ouvert
     and not new.fiche_test
     and (tg_op = 'INSERT' or not old.acces_ouvert or old.fiche_test) then
    raise exception 'Ouverture des espaces exposants : en attente du feu vert de Morgan.'
      using errcode = '42501',
            hint = 'Seules les fiches de test s''ouvrent avant le feu vert. Les accès déjà ouverts restent ouverts.';
  end if;

  -- c. Avant le feu vert, une fiche de test (ouverte ou non) ne reçoit pas de vraie adresse sans l'admin complet.
  --    emails_acces est déjà normalisé (exposants_normaliser passe avant, ordre alphabétique).
  if tg_op = 'UPDATE'
     and new.fiche_test
     and not prive.admin_complet_ou_cle()
     and exists (select 1 from unnest(new.emails_acces) as x(email)
                  where not (x.email = any (coalesce(old.emails_acces, '{}'))) and not prive.email_fictif_ou_flore(x.email)) then
    raise exception 'Ouverture des espaces exposants : en attente du feu vert de Morgan. Sur une fiche de test, seul l''admin complet ajoute une adresse de connexion (une adresse fictive ou @flore-festival.fr reste possible).'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function prive.admin_complet_ou_cle(), prive.email_fictif_ou_flore(text), prive.exposants_ouverture_verrou()
  from public, anon, authenticated;

-- Après exposants_normaliser (ordre alphabétique des déclencheurs) : acces_ouvert n'est jamais nul ici
drop trigger if exists exposants_ouverture_verrou on public.exposants;
create trigger exposants_ouverture_verrou before insert or update on public.exposants
  for each row execute function prive.exposants_ouverture_verrou();

-- Donner ou retirer le feu vert : admin complet seulement, avec une erreur claire pour les autres
create or replace function public.ouverture_exposants_regler(p_ouvert boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.est_admin_complet() then
    raise exception 'Seul l''admin complet donne ou retire le feu vert d''ouverture des espaces exposants.' using errcode = '42501';
  end if;
  if p_ouvert is null then
    raise exception 'Indiquez si le feu vert est donné (oui) ou retiré (non).';
  end if;
  update public.parametres set ouverture_exposants = p_ouvert where id;
  return jsonb_build_object('ouverture_exposants', p_ouvert);
end;
$$;
revoke execute on function public.ouverture_exposants_regler(boolean) from public, anon;
grant execute on function public.ouverture_exposants_regler(boolean) to authenticated;

comment on function public.ouverture_exposants_regler(boolean) is
  'Feu vert d''ouverture des espaces exposants (vrai) ou retour en attente (faux). Admin complet seulement, sinon erreur 42501. Renvoie {ouverture_exposants}. Retirer le feu vert ne ferme aucun accès. Journal : parametres_journal.';

-- ===========================================================================
-- 2. Mise en ligne de la fiche publique : seulement une fiche prête
-- ===========================================================================
-- Ce qui manque pour mettre la fiche en ligne, dans l'ordre où le comité le traite : [{code, texte}]
create or replace function prive.fiche_publique_manques(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e         public.exposants;
  v_recus   integer;
  v_refaire integer;
  v_prods   integer;
  v_manques jsonb := '[]'::jsonb;
begin
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select count(*) filter (where d.etat = 'recu'), count(*) filter (where d.etat = 'a_refaire')
    into v_recus, v_refaire
    from public.documents d
   where d.exposant_id = p_id;
  select count(*) into v_prods from public.produits x where x.exposant_id = p_id;

  if e.etape in ('refuse', 'desiste') then
    v_manques := v_manques || jsonb_build_object('code', 'structure_inactive', 'texte',
      case e.etape when 'refuse' then 'la structure est refusée' else 'la structure s''est désistée' end);
  end if;
  if nullif(btrim(e.nom_affiche), '') is null then
    v_manques := v_manques || jsonb_build_object('code', 'nom', 'texte', 'le nom affiché manque');
  end if;
  if e.facture_ticket is distinct from 'payee' then
    v_manques := v_manques || jsonb_build_object('code', 'emplacement_non_paye', 'texte', 'l''emplacement n''est pas payé');
  end if;
  if v_recus > 0 then
    v_manques := v_manques || jsonb_build_object('code', 'documents_a_verifier', 'nombre', v_recus, 'texte',
      v_recus || case when v_recus > 1 then ' documents reçus à vérifier' else ' document reçu à vérifier' end);
  end if;
  if v_refaire > 0 then
    v_manques := v_manques || jsonb_build_object('code', 'documents_a_refaire', 'nombre', v_refaire, 'texte',
      v_refaire || case when v_refaire > 1 then ' documents à refaire' else ' document à refaire' end);
  end if;
  if v_prods = 0 then
    v_manques := v_manques || jsonb_build_object('code', 'aucun_produit', 'texte', 'aucun produit déclaré');
  elsif e.produits_verifies_le is null then
    v_manques := v_manques || jsonb_build_object('code', 'produits_non_verifies', 'texte', 'les produits ne sont pas vérifiés');
  end if;
  return v_manques;
end;
$$;
revoke execute on function prive.fiche_publique_manques(uuid) from public, anon, authenticated;

-- Publier (ou mettre à jour) la fiche publique : mêmes droits qu'avant, plus la règle « fiche prête »
create or replace function public.fiche_publique_publier(p_exposant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(public.email_connecte(), 'claude');
  v_en_ligne boolean;
  v_manques jsonb;
  v_contenu jsonb;
begin
  if p_exposant_id is null or not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Action réservée à l''équipe FLORE qui suit cet exposant.' using errcode = '42501';
  end if;
  select e.fiche_site_active into v_en_ligne from public.exposants e where e.id = p_exposant_id for update;
  if not found then
    raise exception 'Cette structure n''existe plus.';
  end if;
  v_manques := prive.fiche_publique_manques(p_exposant_id);
  if jsonb_array_length(v_manques) > 0 then
    raise exception '%',
      case when v_en_ligne
           then 'La fiche en ligne ne peut pas être mise à jour : '
           else 'La fiche ne peut pas être mise en ligne : ' end
      || (select string_agg(m ->> 'texte', ', ' order by o) from jsonb_array_elements(v_manques) with ordinality as t(m, o))
      || '.'
      || case when v_en_ligne then ' La version déjà publiée reste en ligne.' else '' end
      using errcode = 'P0001',
            detail = jsonb_build_object('manques', v_manques)::text;
  end if;
  v_contenu := prive.contenu_public(p_exposant_id);
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.publication', 'oui', true);
  update public.exposants
     set fiche_site_active = true, fiche_publique = v_contenu, fiche_publique_le = now(), fiche_publique_par = v_qui
   where id = p_exposant_id;
  perform set_config('flore.publication', '', true);
  return jsonb_build_object('active', true, 'le', now(), 'modifiee', false);
end;
$$;
revoke execute on function public.fiche_publique_publier(uuid) from public, anon;
grant execute on function public.fiche_publique_publier(uuid) to authenticated;

comment on function public.fiche_publique_publier(uuid) is
  'Met en ligne (ou à jour) l''instantané public d''une fiche. Écriture sur l''exposant requise. Refusé tant que la fiche n''est pas prête : nom affiché, emplacement payé, aucun document reçu non vérifié ni à refaire, au moins un produit, produits vérifiés, structure ni refusée ni désistée. Le détail de l''erreur donne la liste {manques: [{code, texte}]}.';

-- ===========================================================================
-- 3. Profil de la personne connectée (bloc utilisateur du QG)
-- ===========================================================================
create or replace function public.mon_profil()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.email_connecte() is null then null else
           jsonb_build_object(
             'email',    public.email_connecte(),
             'nom',      coalesce((select m.nom from public.membres m where m.email = public.email_connecte()),
                                  (select a.nom from public.admins a where a.email = public.email_connecte() and a.role = 'admin')),
             'fonction', (select m.fonction from public.membres m where m.email = public.email_connecte()),
             'admin',    public.est_admin_complet())
         end
$$;
revoke execute on function public.mon_profil() from public, anon;
grant execute on function public.mon_profil() to authenticated;

comment on function public.mon_profil() is
  'Profil de la personne connectée : {email, nom, fonction, admin}. nom : membres, sinon admins (admin complet) ; fonction : membres ; admin : admin complet. Nul sans compte connecté. Rien sur les autres personnes.';

-- ===========================================================================
-- 4. Table admins : lisible par l'admin complet seulement
-- ===========================================================================
drop policy if exists admins_lecture_admin on public.admins;
create policy admins_lecture_admin on public.admins for select to authenticated using (public.est_admin_complet());

-- ======================================================================
-- 20261212030000_partenaires_echeances_activation.sql
-- ======================================================================
-- FLORE 2027 · QG · Partenaires : échéances du contrat cochées une à une, activation suivie par un responsable
-- Pourquoi (audit Partenaires et Activations du 11/12/2026) :
--   1. Marquer une échéance du contrat « faite » (facture émise, pièce envoyée) était impossible dans l'écran :
--      l'état vit dans partenaires.donnees.echeances, un JSON qu'il fallait réécrire en entier, au risque d'écraser
--      ce qu'une autre personne venait d'enregistrer. Désormais une fonction coche ou décoche UNE échéance,
--      sous verrou, et le note au journal. Un encaissement ne se coche jamais ici : le BP 2027 fait foi.
--   2. Un responsable de partenaire (event manager) ne pouvait ni lire ni remplir la mise en place du jour J et les
--      conférences de son partenaire : outils_docs suivait les droits de toute la rubrique Partenaires, montants compris.
--      Désormais un accès « Activations » ciblé sur ce partenaire suffit, sans montant et sans les autres partenaires.
--
--   Identifiant d'échéance   chaque échéance (objet de donnees.echeances) porte un « id » texte stable (ech-xxxxxxxxxx),
--                            posé par un déclencheur à l'ajout ou à la modification, gardé ensuite. Un id existant est
--                            épuré (espaces retirés, nombre écrit en texte) ; vide, en double, trop long (plus de
--                            60 caractères) ou d'un autre type : remplacé. Les échéances existantes sont reprises ici.
--                            Rien d'autre ne change dans le JSON.
--   partenaire_echeance_marquer(partenaire, echeance, fait)
--                            partenaire = id ou slug ; écriture sur ce partenaire (peut('partenaires', 'ecriture', slug)),
--                            vérifiée AVANT de verrouiller la ligne ; seules les échéances « à faire par FLORE »
--                            (sens flore) et « à faire par le partenaire » (sens partenaire) se cochent ; fait = vrai
--                            ajoute fait, fait_le, fait_par ; fait = faux les retire (à refaire) ; aucun autre champ,
--                            aucune autre échéance, aucun montant touché.
--   Accès ciblé Partenaires  (rappel, inchangé ici) « Partenaires : <slug> » en écriture donne TOUTE la fiche de ce
--                            partenaire en direct, comme depuis qg_socle_commun : montant_ht compris (le déclencheur
--                            partenaires_budget réécrit alors la ligne du BP 2027, comportement voulu et testé) et le
--                            JSON des échéances compris (un encaissement peut y être coché sans passer par la fonction).
--                            C'est le droit du responsable du CONTRAT. Un event manager reçoit « Activations : <slug> ».
--   Activation d'un partenaire
--                            mise en place (outils_docs, outil « partenaires », chemin mise_en_place) et conférences
--                            (chemin conferences), rangées par donnees.partenaire = id du partenaire : lecture et écriture
--                            avec un accès sur CE partenaire, dans la rubrique Activations (cible = slug, ce que propose
--                            l'onglet Accès : « Activations : <slug> ») ou Partenaires (toute la rubrique ou cible = slug).
--                            Un accès Activations SANS cible ne donne rien de plus qu'avant : les présentations 3D de la
--                            rubrique, jamais l'activation ni la carte d'un partenaire (prospects et partenaires pas
--                            encore annoncés compris). Le sens de « Activations » (toute la rubrique) ne change donc pas.
--                            « Activations : <slug> » ne lit ni la table partenaires, ni les contrats, ni les livrables,
--                            ni le BP : seulement l'activation de son partenaire et sa carte par partenaires_activations().
--   partenaires_activations() la carte des partenaires dont la personne suit l'activation : nom, palier, formule, statut,
--                            annonce publique, couleur, contact, conférences prévues, droit d'écriture ; jamais de montant,
--                            de règle du contrat, d'échéance, de note ni de document.
-- Aucune donnée ici (dépôt public). Rien pour anon. Personne n'a de nouvel accès tant que Morgan ne l'a pas donné
-- dans l'onglet Accès ; donner un accès n'envoie rien.

-- ===========================================================================
-- 1. Un identifiant stable pour chaque échéance du contrat
-- ===========================================================================
create or replace function droits.partenaires_echeances_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_liste  jsonb := new.donnees -> 'echeances';
  v_res    jsonb := '[]'::jsonb;
  v_vus    text[] := '{}';
  v_e      jsonb;
  v_id     text;
  v_change boolean := false;
begin
  if jsonb_typeof(v_liste) is distinct from 'array' then
    return new;
  end if;
  for v_e in select t.e from jsonb_array_elements(v_liste) with ordinality as t(e, n) order by t.n loop
    if jsonb_typeof(v_e) = 'object' then
      -- Un identifiant est un texte sans espace autour : un nombre devient son texte, tout autre type ne compte pas
      v_id := nullif(case jsonb_typeof(v_e -> 'id')
                       when 'string' then btrim(v_e ->> 'id', E' \t\r\n')
                       when 'number' then v_e ->> 'id'
                     end, '');
      -- Absent, en double ou trop long : un nouvel identifiant, jamais déjà pris dans la liste
      if v_id is null or v_id = any (v_vus) or char_length(v_id) > 60 then
        loop
          v_id := 'ech-' || left(replace(gen_random_uuid()::text, '-', ''), 10);
          exit when not (v_id = any (v_vus))
                and not exists (select 1 from jsonb_array_elements(v_liste) as y(e)
                                 where btrim(y.e ->> 'id', E' \t\r\n') = v_id);
        end loop;
      end if;
      -- Réécrit seulement s'il change (nouveau, épuré ou passé en texte)
      if (v_e -> 'id') is distinct from to_jsonb(v_id) then
        v_e := v_e || jsonb_build_object('id', v_id);
        v_change := true;
      end if;
      v_vus := v_vus || v_id;
    end if;
    v_res := v_res || jsonb_build_array(v_e);
  end loop;
  if v_change then
    new.donnees := jsonb_set(new.donnees, '{echeances}', v_res);
  end if;
  return new;
end;
$$;

create trigger partenaires_echeances_ids before insert or update of donnees on public.partenaires
  for each row execute function droits.partenaires_echeances_ids();

-- Les échéances déjà en base reçoivent leur identifiant, ou le voient épuré (le journal note la modification,
-- auteur « claude ») : seules les fiches où le déclencheur change quelque chose sont réécrites.
update public.partenaires p
   set donnees = p.donnees
 where jsonb_typeof(p.donnees -> 'echeances') = 'array'
   and (exists (select 1 from jsonb_array_elements(p.donnees -> 'echeances') as e(x)
                 where jsonb_typeof(e.x) = 'object'
                   and (jsonb_typeof(e.x -> 'id') is distinct from 'string'
                        or e.x ->> 'id' <> btrim(e.x ->> 'id', E' \t\r\n')
                        or char_length(e.x ->> 'id') not between 1 and 60))
        or (select count(*) <> count(distinct e.x ->> 'id')
              from jsonb_array_elements(p.donnees -> 'echeances') as e(x)
             where jsonb_typeof(e.x) = 'object'));

-- ===========================================================================
-- 2. Cocher ou décocher une échéance, sans réécrire tout le JSON
-- ===========================================================================
create or replace function public.partenaire_echeance_marquer(p_partenaire text, p_echeance text, p_fait boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text := coalesce(public.email_connecte(), nullif(current_setting('flore.qui', true), ''), 'claude');
  v_cle  text := lower(btrim(coalesce(p_partenaire, '')));
  v_ech  text := btrim(coalesce(p_echeance, ''), E' \t\r\n');
  v_id   uuid;
  v_slug text;
  v_p    public.partenaires;
  v_idx  integer;
  v_e    jsonb;
  v_n    jsonb;
begin
  if p_fait is null then
    raise exception 'Indiquez si l''échéance est faite ou à refaire.' using errcode = '22023';
  end if;

  -- Le droit d'abord, sans verrou : un compte sans droit ne pose jamais de verrou sur la fiche d'un partenaire
  select p.id, p.slug into v_id, v_slug
    from public.partenaires p
   where p.id = droits.uuid_ou_null(v_cle) or p.slug = v_cle
   order by (p.id = droits.uuid_ou_null(v_cle)) desc nulls last
   limit 1;
  if v_id is null or not droits.peut('partenaires', 'ecriture', v_slug) then
    if v_id is null and droits.peut('partenaires', 'ecriture') then
      raise exception 'Partenaire introuvable.' using errcode = 'P0002';
    end if;
    raise exception 'Accès refusé : il faut l''écriture sur ce partenaire.' using errcode = '42501';
  end if;

  -- Puis la ligne est verrouillée jusqu'à la fin : deux coches simultanées ne s'écrasent pas
  select * into v_p from public.partenaires p where p.id = v_id for update;
  if not found then
    raise exception 'Partenaire introuvable.' using errcode = 'P0002';
  end if;
  if v_p.slug is distinct from v_slug and not droits.peut('partenaires', 'ecriture', v_p.slug) then
    raise exception 'Accès refusé : il faut l''écriture sur ce partenaire.' using errcode = '42501';
  end if;

  select (t.n - 1)::integer, t.e into v_idx, v_e
    from jsonb_array_elements(case when jsonb_typeof(v_p.donnees -> 'echeances') = 'array'
                                   then v_p.donnees -> 'echeances' else '[]'::jsonb end) with ordinality as t(e, n)
   where jsonb_typeof(t.e) = 'object'
     and v_ech <> ''
     and t.e ->> 'id' = v_ech
   order by t.n
   limit 1;
  if v_idx is null then
    raise exception 'Échéance introuvable : la fiche a changé, rechargez-la.' using errcode = 'P0002';
  end if;
  if lower(btrim(coalesce(v_e ->> 'sens', ''))) = 'encaissement' then
    raise exception 'Un encaissement ne se coche pas ici : le BP 2027 fait foi.' using errcode = '42501';
  end if;
  if coalesce(v_e ->> 'sens', '') not in ('flore', 'partenaire') then
    raise exception 'Seules les échéances à faire par FLORE ou par le partenaire se cochent.' using errcode = '22023';
  end if;

  -- Déjà dans l'état demandé : rien n'est écrit, rien n'est noté
  if coalesce(v_e -> 'fait' = 'true'::jsonb, false) = p_fait then
    return v_e;
  end if;

  if p_fait then
    v_n := v_e || jsonb_build_object('fait', true, 'fait_le', to_jsonb(now()), 'fait_par', v_qui);
  else
    v_n := v_e - 'fait' - 'fait_le' - 'fait_par';
  end if;

  perform set_config('flore.qui', v_qui, true);
  update public.partenaires
     set donnees = jsonb_set(donnees, array['echeances', v_idx::text], v_n)
   where id = v_p.id;

  -- Journal lisible (section partenaires : admin complet seulement), en plus de la ligne du déclencheur commun
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case when p_fait then 'echeance_faite' else 'echeance_a_refaire' end, 'partenaires',
          jsonb_strip_nulls(jsonb_build_object(
            'id', v_p.id, 'slug', v_p.slug, 'nom', v_p.nom,
            'echeance', v_e ->> 'id', 'date', v_e ->> 'date', 'quoi', v_e ->> 'quoi',
            'sens', v_e ->> 'sens', 'article', v_e ->> 'article')));

  return v_n;
end;
$$;

-- ===========================================================================
-- 3. Activation d'un partenaire : mise en place et conférences avec un accès ciblé
-- ===========================================================================

-- Un accès Activations ciblé sur CE partenaire (cible = slug), membre actif, au niveau demandé. Un accès Activations
-- sans cible (toute la rubrique : les présentations 3D) ne compte pas : il ne donne aucun partenaire.
create or replace function droits.activation_ciblee(p_slug text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_niveau, 'lecture') in ('lecture', 'ecriture')
     and p_slug is not null
     and exists (
           select 1
             from public.membres m
             join public.acces a on a.email = m.email
            where m.email = public.email_connecte()
              and m.actif
              and a.rubrique = 'activations'
              and a.cible is not null
              and a.cible = lower(btrim(p_slug))
              and (a.niveau = 'ecriture' or coalesce(p_niveau, 'lecture') = 'lecture'))
$$;

-- Le document (donnees.partenaire = id du partenaire) relève-t-il d'un partenaire sur lequel la personne a ce niveau :
-- rubrique Partenaires (toute la rubrique ou ce partenaire, admin complet compris) ou Activations ciblée sur ce
-- partenaire ? Identifiant illisible : non.
create or replace function droits.partenaire_activation_permis(p_partenaire text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.partenaires p
                  where p.id = droits.uuid_ou_null(p_partenaire)
                    and (droits.peut('partenaires', p_niveau, p.slug) or droits.activation_ciblee(p.slug, p_niveau)))
$$;

-- Règles ajoutées (permissives : elles s'ajoutent à celles de qg_outils, qui restent pour toute la rubrique).
-- Seulement l'outil « partenaires », seulement ses chemins mise_en_place et conferences ; un document ne change
-- jamais de partenaire vers un partenaire hors de portée (vérifié avant ET après la modification).
create policy outils_docs_activation_lecture on public.outils_docs for select to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'lecture'));
create policy outils_docs_activation_ajout on public.outils_docs for insert to authenticated
  with check (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
              and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));
create policy outils_docs_activation_modif on public.outils_docs for update to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'))
  with check (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
              and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));
create policy outils_docs_activation_suppr on public.outils_docs for delete to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));

-- La carte des partenaires suivis, sans montant : ce qu'il faut pour travailler l'activation, rien de plus.
-- Mêmes droits que les documents : Partenaires (toute la rubrique ou ce partenaire) ou Activations ciblée.
create or replace function public.partenaires_activations()
returns table (id uuid, slug text, nom text, palier text, formule text, statut text, annonce_publique boolean,
               couleur text, contact_nom text, contact_email text, conferences boolean, ecriture boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.nom, p.palier, p.formule, p.statut, p.annonce_publique, p.couleur,
         p.contact_nom, p.contact_email,
         coalesce(p.donnees -> 'conferences' = 'true'::jsonb, false),
         droits.peut('partenaires', 'ecriture', p.slug) or droits.activation_ciblee(p.slug, 'ecriture')
    from public.partenaires p
   where droits.peut('partenaires', 'lecture', p.slug) or droits.activation_ciblee(p.slug, 'lecture')
   order by p.ordre, p.nom
$$;

-- ===========================================================================
-- 4. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function droits.partenaires_echeances_ids() from public, anon, authenticated;
revoke execute on function droits.activation_ciblee(text, text),
  droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean),
  public.partenaires_activations() from public, anon;
grant execute on function droits.activation_ciblee(text, text),
  droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean),
  public.partenaires_activations() to authenticated;
grant execute on function droits.partenaires_echeances_ids(), droits.activation_ciblee(text, text),
  droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean), public.partenaires_activations() to service_role;

-- Temps réel : outils_docs et partenaires sont déjà diffusés (qg_outils, qg_socle_commun) ; les règles ci-dessus
-- s'y appliquent, le responsable ne reçoit que les changements de son partenaire.

-- ======================================================================
-- 20261212040000_technique_rider.sql
-- ======================================================================
-- FLORE 2027 · QG · Technique : rider modifiable par le DT, riders des artistes, bilan de puissance
-- Onglet Technique de admin.flore-festival.fr (vue native #/technique/rider, assets/artistes-rider.js du dépôt flore-admin).
--
-- Pourquoi. Le rider technique global est un document figé : un JSON écrit à la main dans outils_docs
-- (« technique-rider »). Le directeur technique (DT) ne peut ni cocher un point ouvert, ni changer le statut d'un
-- matériel, et la page affiche toujours « Version 1 du 28/11/2026 ». Il ne lit pas non plus le rider de chaque artiste :
-- fiche_tech est dans la table artistes, fermée à la technique parce que ses notes contiennent des échéances de
-- paiement. Enfin, il n'a aucun bilan de puissance face à la capacité électrique du Hall A.
--
--   technique_points       les points ouverts du rider (colonnes Point, Artiste, Action, Échéance du document actuel) :
--                          texte, action, état ouvert ou fait (date et auteur calculés), prioritaire, échéance (date,
--                          ou repère écrit quand il n'y a pas de date), responsable, artistes liés (identifiants)
--   technique_materiel     le matériel (colonnes Poste, Besoin maximum, Demandé par, Devis du prestataire, Statut) :
--                          libellé, quantité, demandé par, prestataire, prévu par le prestataire, statut, note, et
--                          puissance (kW) avec son hall pour le bilan électrique (scène, régies)
--   technique_rider        une seule ligne : version et date calculées (une version de plus par enregistrement, quel
--                          que soit le nombre de lignes changées), état provisoire ou définitif, capacité par hall (kW)
--   artistes_fiches_tech() le rider de chaque artiste (fiche_tech, heures d'arrivée et d'installation) pour la technique,
--                          sans notes ni données libres, sans aucune ligne qui contient un montant ou parle d'argent
--                          (cachet, coût, frais, défraiement, rémunération, acompte…)
--   technique_puissance()  les kW des emplacements du plan publié par hall et par type (technique et plan), plus le
--                          matériel technique qui a une puissance (technique seulement) : jamais d'exposant ni de montant
--   technique_historique() le journal du rider, y compris les changements du document de la direction technique,
--                          lisible par la rubrique technique (le journal général reste à l'admin)
--   droits.contient_montant(texte) le repérage des montants, commun au rider et aux fiches (réutilisable ailleurs)
--
-- Aucun montant dans le rider : son PDF part chez le prestataire scène et chez les équipes son des artistes. Un montant
-- écrit dans un point ou une ligne de matériel est refusé (il va dans le BP) : un nombre collé ou proche d'une devise,
-- de HT ou TTC, ou d'un mot d'argent (« 450 € », « 1200HT », « 500 GBP », « Fr. 450.- », « Coût/jour 300 », « Cachets 800 »),
-- mais pas une mesure ni une année (« 4 m net », « 32 A », « Budget 2027 »). Jamais d'IBAN.
-- Le document de la direction technique (outils_docs « technique-rider ») n'est pas encore contrôlé : il contient
-- encore des montants que seule la direction du festival peut décider de retirer (un contrôle bloquerait toute
-- modification du document) ; le contrôle viendra ensuite.
-- La version imprimée sur les PDF ne repart jamais de 1 : la ligne du rider ne se supprime pas, et les dates de
-- création ne se saisissent pas.
-- Lecture : rubrique technique. Écriture : technique en écriture (directement dans les tables, la base contrôle).
-- Anon : rien. Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; rien n'est envoyé.
-- Le reste du document (informations générales, contacts, principes, patchs, synthèse plateau, notes du planning)
-- reste dans outils_docs « technique-rider » : le modifier compte aussi comme une nouvelle version du rider.
-- Les tables sont créées vides (dépôt public) : la reprise du document actuel se fait par script local, hors dépôt.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.technique_rider (
  id                   text primary key default 'vigueur' check (id = 'vigueur'),
  etat                 text not null default 'provisoire' check (etat in ('provisoire', 'definitif')),
  capacites_kw         jsonb not null default '{}'::jsonb check (jsonb_typeof(capacites_kw) = 'object'),
                       -- { "A": <kW>, "B": <kW> } : puissance disponible par hall, à comparer à technique_puissance()
  version              integer not null default 1 check (version >= 1),         -- calculée, jamais saisie
  derniere_transaction bigint,                                                  -- interne : une version par enregistrement
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),                      -- date de la version
  maj_par              text
);

create table public.technique_points (
  id            uuid primary key default gen_random_uuid(),
  texte         text not null check (char_length(btrim(texte)) between 1 and 400),   -- le point : « Backline de … »
  action        text check (char_length(action) <= 1000),                           -- ce qu'il faut faire
  etat          text not null default 'ouvert' check (etat in ('ouvert', 'fait')),
  prioritaire   boolean not null default false,                                      -- à traiter en premier
  echeance      date,
  echeance_note text check (char_length(echeance_note) <= 200),   -- repère sans date : « Avant la signature du contrat »
  responsable   text check (char_length(responsable) <= 160),
  artistes      uuid[] not null default '{}' check (cardinality(artistes) <= 20),     -- identifiants de public.artistes
  fait_le       timestamptz,                                                         -- calculés au passage à « fait »
  fait_par      text,
  ordre         integer not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text,
  check ((etat = 'fait') = (fait_le is not null))
);
create index technique_points_ordre on public.technique_points (etat, ordre);
create index technique_points_artistes on public.technique_points using gin (artistes);

create table public.technique_materiel (
  id          uuid primary key default gen_random_uuid(),
  libelle     text not null check (char_length(btrim(libelle)) between 1 and 200),   -- le poste : diffusion, console…
  quantite    text check (char_length(quantite) <= 300),       -- besoin maximum : « 4 liaisons sur un même set »
  demande_par text check (char_length(demande_par) <= 600),    -- artistes et exigences de leur fiche technique
  prestataire text check (char_length(prestataire) <= 160),
  prevu       text check (char_length(prevu) <= 300),          -- ce que prévoit le devis du prestataire (modèle, nombre)
  statut      text not null default 'a_prevoir' check (statut in ('a_prevoir', 'a_verifier', 'couvert', 'sans_objet')),
  note        text check (char_length(note) <= 1000),
  kw          numeric(7,2) check (kw is null or (kw >= 0 and kw <= 2000)),            -- puissance électrique estimée
  hall        text check (hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')),
  ordre       integer not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check (kw is null or hall is not null)
);
create index technique_materiel_ordre on public.technique_materiel (ordre);

-- ===========================================================================
-- 2. Contrôles : aucun montant ni IBAN ; textes vides ramenés à null ; artistes existants ; « fait » daté
-- ===========================================================================
-- Vrai si le texte contient un montant. Un nombre est un montant quand il est collé ou proche d'un marqueur d'argent :
--   une devise après lui : « 450 € », « 2 k€ », « 1,2 M€ », « 450euros », « 500 GBP », « 5 000 NOK », « 800 CHF »,
--     « 450 dollars », « 450 livres », « 5 000 couronnes » (3 chiffres au moins : « 2 couronnes » d'éclairage n'en est pas)
--   une devise avant lui : « € 90 », « $500 », « CHF 800 », « EUR 450 », « Fr. 450.- »
--   HT, TTC, net ou brut juste après lui : « 1200HT », « 1 200 H.T. », « 1200 T.T.C. », « 450 E HT », « 1200 net »
--   la notation suisse : « 450.- », « 450,- » ; un nombre en lettres : « mille euros » ; « 4 000 de budget »
--   un mot d'argent (cachet, prix, coût, budget, montant, devis, tarif, buyout, fee, frais, rémunération, défraiement,
--     acompte, solde, facture, honoraires, enveloppe, per diem, indemnité, salaire, paiement, HT, TTC ; singulier ou
--     pluriel) suivi, à quelques mots près, d'un nombre qui termine la phrase ou qu'accompagne « par », « pour », « la »,
--     « net »… : « Cachets 800 », « Montant : 1200 », « Devis : 1 200 », « Coût/jour 300 », « Prix unitaire 30 »,
--     « Budget scène 4000 », « Tarif 300 par jour »
-- Pas un montant : une mesure ou un objet compté (« Hauteur libre 4 m net », « 2 x 12 kW », « 32 A tétra », « 4 retours
-- 15 pouces », « Devis : 2 consoles », « montants 3 m de structure »), une année de 2020 à 2039 après un mot d'argent
-- (« Budget 2027 », « Tarifs 2027 du prestataire » ; « Cachet 2000 » reste un montant), une date ou une heure (« Devis attendu le 15/01 », « 20:05 »), un numéro
-- (« Devis n° 12 », « Devis : v2 »), « le prestataire livre 2 consoles », « 10 HTTP », « 2 eurorack ».
-- Pas repérés, volontairement (trop proches du vocabulaire d'un rider) : « 2k » (projecteur de 2 kW), « 450 e »
-- (ordinal), « 450 balles », « Total 1 234 », « Location : 450 ».
-- Les blancs (insécables, fins, retours à la ligne) comptent comme une espace. Expressions insensibles à la casse ;
-- \m et \M : début et fin de mot.
-- Filet de sécurité contre un montant écrit ou collé par erreur dans le rider (il part chez le prestataire et les artistes),
-- pas une barrière contre un rédacteur décidé (« quatre cent cinquante » passerait) : la technique n'a de toute façon accès
-- à aucun cachet. Limites connues écrites dans le bloc de tests.
create or replace function droits.contient_montant(p_texte text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- Un nombre : « 450 », « 1 200 », « 1.200,00 », « 0,80 », « 1'200 »
  nombre    constant text := '[0-9]+(?:[ .''\u2019][0-9]{3})*(?:[.,][0-9]+)?';
  -- Une devise écrite après le nombre (après « k » ou « M » éventuel)
  devise    constant text := '(?:[€$£¥₣₹₽₩₺₪]|(?:euros?|eur|usd|gbp|chf|nok|sek|dkk|cad|aud|nzd|jpy|pln|czk|huf|ron|inr|rub|kr|dollars?|livres?|sterling|francs?)\M)';
  -- Une devise écrite avant le nombre (sans « livre » : « le prestataire livre 2 consoles »)
  devise_av constant text := '(?:[€$£¥₣₹₽₩₺₪]|\m(?:euros?|eur|usd|gbp|chf|nok|sek|dkk|nzd|jpy|pln|czk|huf|ron|inr|rub|dollars?|kr|s?fr)\M\.?|\ms?fr\.)';
  -- HT et TTC, avec ou sans points
  taxe      constant text := '(?:(?:ht|ttc)\M|h\. ?t\.?(?![[:alpha:]])|t\. ?t\. ?c\.?(?![[:alpha:]]))';
  -- Les mots d'argent, au singulier comme au pluriel
  mot       constant text := '\m(?:cachets?|prix|co[uûÛ]ts?|budgets?|montants?|devis|tarifs?|buy[ -]?outs?|fees?|frais'
                          || '|r[éeÉE]mun[éeÉE]rations?|d[éeÉE]fraiements?|acomptes?|soldes?|factures?|honoraires?'
                          || '|enveloppes?|per[ -]?diems?|indemnit[éeÉE]s?|salaires?|paiements?|ht|ttc|h\.t\.?|t\.t\.c\.?)(?![[:alpha:]])';
  -- Entre le mot d'argent et le nombre : rien (« Prix30 »), ou au plus 25 caractères sans chiffre ni ponctuation
  -- (« / », « : », « - » et quelques mots compris, une année aussi : « Budget 2027 : 4 000 ») qui ne finissent pas par
  -- une lettre (« Devis : v2 » est une version). Ni « n° » ni « # » : « Devis n° 12 » est un numéro.
  ecart     constant text := '(?:(?:[^0-9,;.!?\[\]{}°#]|\m20[23][0-9]\M){0,24}[^[:alnum:],;.!?()\[\]{}°#])?';
  -- Une année de 2020 à 2039 juste après le mot d'argent n'est pas un montant (« Budget 2027 », « Tarifs 2027 du prestataire »)
  pas_annee constant text := '(?!20[23][0-9](?![0-9]|[ .,''\u2019][0-9]))';
  -- Après le nombre : fin du texte, ponctuation (pas une décimale, ni une date « 15/01 », ni une heure « 14:00 »), ou un
  -- mot qui accompagne un montant (« 300 par jour », « 800 pour le groupe », « 30 la journée »). Une unité ou un objet
  -- (« 3 m », « 12 kW », « 2 consoles ») n'en fait pas un montant.
  fin       constant text := '(?= ?(?:$|[,.](?![0-9])|[;!?()+%=*]|[:/\-\u2013\u2014](?![0-9]{1,2}(?![0-9]))'
                          || '|(?:nets?|bruts?|pour|par|la|le|les|max|maxi|maximum|mini|minimum|environ|hors|tout|tous)(?![[:alpha:]])'
                          || '|l[''\u2019]))';
  t text;
begin
  -- Caractères invisibles ou de mise en forme retirés (un copier-coller de PDF en contient : « 450⁠€ »),
  -- puis tous les blancs (insécables, fins, retours à la ligne) ramenés à une espace
  t := regexp_replace(coalesce(p_texte, ''),
         '[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]',
         '', 'g');
  t := regexp_replace(t, '[[:space:]\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g');
  return t ~* ('[0-9] ?\(? ?(?:[km] ?)?' || devise)                     -- « 450 € », « 2 k€ », « 500 GBP », « 450 (€) »
      or t ~* '[0-9] ?(?:nets?|bruts?)\M'                             -- « 1200 net » (pas « 4 m net »)
      or t ~* '[0-9]{3} ?couronnes?\M'                                -- « 5 000 couronnes »
      or t ~* ('[0-9] ?(?:[[:alpha:]]{1,4} )?' || taxe)               -- « 1200HT », « 450 E HT », « 1 200 H.T. »
      or t ~* (devise_av || ' ?[:=]? ?[0-9]')                         -- « € 90 », « CHF 800 », « Fr. 450.- », « kr 5000 »
      or t ~* '\m(?:eur|usd|gbp|chf|nok|sek|dkk|nzd|jpy|pln|czk|huf|ron|inr|rub|kr)[0-9]' -- code collé : « EUR450 », « GBP1500 »
      or t ~* ('\m(?:aud|cad)\M ?[:=]? ?' || nombre || fin)          -- « AUD 500 », « CAD 500 » (ni « fichier CAD 3D », ni « CAD : 3 vues »)
      or t ~* '[0-9][.,]-(?![0-9])'                                   -- notation suisse : « 450.- », « 450,- »
      or t ~* ('\m(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?'
               || '|trente|quarante|cinquante|soixante|cents?|mille|millions?|milliards?)[ -](?:d[''\u2019] ?)?'
               || '(?:euros?|dollars?|francs?)\M')                     -- « mille euros », « deux millions d'euros »
      or t ~* ('[0-9] ?(?:de |d[''\u2019] ?)(?:cachets?|budgets?|frais|acomptes?|d[éeÉE]fraiements?|r[éeÉE]mun[éeÉE]rations?'
               || '|honoraires?|soldes?|per[ -]?diems?|indemnit[éeÉE]s?)\M')    -- « 4 000 de budget », « 200 d'acompte »
      or t ~* (mot || ecart || pas_annee || nombre || fin);            -- « Cachets 800 », « Coût/jour 300 »
end;
$$;

-- Un montant n'a rien à faire dans le rider : il part chez le prestataire et chez les équipes des artistes. Il va dans le BP.
create or replace function droits.technique_refuser(p_textes text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if droits.contient_montant(p_textes) then
    raise exception 'Pas de montant dans le rider : il part chez le prestataire et les artistes. Le montant va dans le BP.'
      using errcode = '22023';
  end if;
  if droits.contient_iban(p_textes) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
end;
$$;

create or replace function droits.technique_points_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_avant uuid[] := '{}';
begin
  -- Date de création : jamais saisie
  if tg_op = 'UPDATE' then
    v_avant := old.artistes;
    new.cree_le := old.cree_le;
  else
    new.cree_le := now();
  end if;
  new.texte         := btrim(new.texte);
  new.action        := nullif(btrim(new.action), '');
  new.echeance_note := nullif(btrim(new.echeance_note), '');
  new.responsable   := nullif(btrim(new.responsable), '');
  -- Artistes liés : un artiste ajouté doit exister (la technique ne lit pas la table artistes : on vérifie ici).
  -- Un artiste déjà lié puis supprimé est retiré sans bloquer l'enregistrement.
  if exists (select 1 from unnest(new.artistes) as x(id)
              where x.id is null
                 or (not (x.id = any (v_avant)) and not exists (select 1 from public.artistes a where a.id = x.id))) then
    raise exception 'Artiste inconnu : choisissez-le dans la liste des artistes.' using errcode = '22023';
  end if;
  new.artistes := coalesce((select array_agg(distinct x.id) from unnest(new.artistes) as x(id)
                             where exists (select 1 from public.artistes a where a.id = x.id)), '{}');
  -- « Fait » : date et auteur calculés ; rouvrir un point les efface
  if new.etat = 'fait' and (tg_op = 'INSERT' or old.etat <> 'fait') then
    new.fait_le := now();
    new.fait_par := v_qui;
  elsif new.etat = 'fait' then
    new.fait_le := old.fait_le;
    new.fait_par := old.fait_par;
  else
    new.fait_le := null;
    new.fait_par := null;
  end if;
  perform droits.technique_refuser(concat_ws(' ', new.texte, new.action, new.echeance_note, new.responsable));
  return new;
end;
$$;

create or replace function droits.technique_materiel_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Date de création : jamais saisie
  if tg_op = 'UPDATE' then
    new.cree_le := old.cree_le;
  else
    new.cree_le := now();
  end if;
  new.libelle     := btrim(new.libelle);
  new.quantite    := nullif(btrim(new.quantite), '');
  new.demande_par := nullif(btrim(new.demande_par), '');
  new.prestataire := nullif(btrim(new.prestataire), '');
  new.prevu       := nullif(btrim(new.prevu), '');
  new.note        := nullif(btrim(new.note), '');
  if new.kw is not null and new.hall is null then
    raise exception 'Puissance : indiquez dans quel hall elle est consommée.' using errcode = '22023';
  end if;
  perform droits.technique_refuser(concat_ws(' ', new.libelle, new.quantite, new.demande_par, new.prestataire, new.prevu, new.note));
  return new;
end;
$$;

-- La ligne du rider : version et date calculées. Une version de plus par transaction (un enregistrement de l'écran),
-- quel que soit le nombre de lignes changées. Un enregistrement direct sans changement ne crée pas de version ;
-- la version et les dates ne se saisissent jamais.
create or replace function droits.technique_rider_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tx  bigint := txid_current();
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if exists (select 1 from jsonb_each(new.capacites_kw) as c(hall, kw)
              where c.hall not in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')
                 or case when jsonb_typeof(c.kw) = 'number' then (c.kw)::numeric not between 0 and 100000 else true end) then
    raise exception 'Capacité : une puissance en kW (nombre positif) pour un hall connu (A, B, C, auditorium, extérieur, autre).'
      using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    new.derniere_transaction := v_tx;
    new.cree_le := now();
    new.maj_le := now();
    new.maj_par := v_qui;
    return new;
  end if;
  new.cree_le := old.cree_le;
  if pg_trigger_depth() = 1 and new.etat is not distinct from old.etat and new.capacites_kw is not distinct from old.capacites_kw then
    new.version := old.version;
    new.derniere_transaction := old.derniere_transaction;
    new.maj_le := old.maj_le;
    new.maj_par := old.maj_par;
    return new;
  end if;
  new.version := old.version + case when old.derniere_transaction is distinct from v_tx then 1 else 0 end;
  new.derniere_transaction := v_tx;
  new.maj_le := now();
  new.maj_par := v_qui;
  return new;
end;
$$;

-- Un point, un matériel ou le document de la direction technique change : nouvelle version du rider
create or replace function droits.technique_nouvelle_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'maj_le' - 'maj_par' - 'version') = (to_jsonb(old) - 'maj_le' - 'maj_par' - 'version') then
    return null;
  end if;
  update public.technique_rider set maj_le = now() where id = 'vigueur';
  if not found then
    insert into public.technique_rider (id) values ('vigueur') on conflict (id) do nothing;
  end if;
  return null;
end;
$$;

-- Journal : qui, quoi, quand ; pour une modification, les valeurs nouvelles et, dans « avant », les anciennes ;
-- une suppression garde tout le contenu (rien ne se perd). Les colonnes calculées n'y figurent pas.
create or replace function droits.technique_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_calc    text[] := array['cree_le', 'maj_le', 'maj_par', 'version', 'derniere_transaction', 'fait_le', 'fait_par'];
  v_nouv    jsonb;
  v_avant   jsonb;
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur), jsonb_object_agg(n.cle, to_jsonb(old) -> n.cle)
      into v_nouv, v_avant
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle <> all (v_calc)
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_nouv is null then return null; end if;
    v_details := jsonb_strip_nulls(jsonb_build_object('id', to_jsonb(new) -> 'id', 'texte', to_jsonb(new) -> 'texte',
                                                      'libelle', to_jsonb(new) -> 'libelle'))
                 || v_nouv || jsonb_build_object('avant', v_avant);
  elsif tg_op = 'INSERT' then
    v_details := jsonb_strip_nulls(to_jsonb(new) - v_calc);
  else
    v_details := jsonb_strip_nulls(to_jsonb(old) - v_calc);
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

-- Un artiste supprimé disparaît des points qui le citaient. Quand une seule instruction supprime plusieurs artistes,
-- ce déclencheur passe une fois par artiste, après la suppression de tous : on retire donc du point chaque
-- identifiant qui n'existe plus (sinon le contrôle des points refuserait l'artiste suivant, déjà supprimé).
create or replace function droits.technique_artiste_supprime()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.technique_points p
     set artistes = coalesce((select array_agg(x.id) from unnest(p.artistes) as x(id)
                               where exists (select 1 from public.artistes a where a.id = x.id)), '{}')
   where old.id = any (p.artistes);
  return null;
end;
$$;

-- La ligne du rider ne se supprime jamais (ni par l'admin, ni par la clé de service) : elle porte la version imprimée
-- sur les PDF, et recréée elle repartirait de la version 1.
create or replace function droits.technique_rider_garder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La ligne du rider ne se supprime pas : elle porte la version imprimée sur les PDF.' using errcode = '42501';
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal et version
create trigger technique_points_a_controler before insert or update on public.technique_points
  for each row execute function droits.technique_points_controler();
create trigger technique_points_avant before insert or update on public.technique_points
  for each row execute function droits.socle_avant();
create trigger technique_points_journal after insert or update or delete on public.technique_points
  for each row execute function droits.technique_journal();
create trigger technique_points_version after insert or update or delete on public.technique_points
  for each row execute function droits.technique_nouvelle_version();

create trigger technique_materiel_a_controler before insert or update on public.technique_materiel
  for each row execute function droits.technique_materiel_controler();
create trigger technique_materiel_avant before insert or update on public.technique_materiel
  for each row execute function droits.socle_avant();
create trigger technique_materiel_journal after insert or update or delete on public.technique_materiel
  for each row execute function droits.technique_journal();
create trigger technique_materiel_version after insert or update or delete on public.technique_materiel
  for each row execute function droits.technique_nouvelle_version();

create trigger technique_rider_avant before insert or update on public.technique_rider
  for each row execute function droits.technique_rider_avant();
create trigger technique_rider_journal after insert or update or delete on public.technique_rider
  for each row execute function droits.technique_journal();
create trigger technique_rider_garder before delete on public.technique_rider
  for each row execute function droits.technique_rider_garder();
create trigger technique_rider_garder_vider before truncate on public.technique_rider
  for each statement execute function droits.technique_rider_garder();

-- Le document de la direction technique (outils_docs « technique-rider ») fait partie du rider
create trigger outils_docs_technique_version after insert or update on public.outils_docs
  for each row when (new.outil = 'technique-rider') execute function droits.technique_nouvelle_version();
create trigger outils_docs_technique_version_suppr after delete on public.outils_docs
  for each row when (old.outil = 'technique-rider') execute function droits.technique_nouvelle_version();

create trigger artistes_technique_points after delete on public.artistes
  for each row execute function droits.technique_artiste_supprime();

-- La ligne unique du rider (sans contenu : la capacité des halls se renseigne dans la base, pas dans ce dépôt)
insert into public.technique_rider (id) values ('vigueur');

-- ===========================================================================
-- 3. Qui peut quoi
-- ===========================================================================
alter table public.technique_rider    enable row level security;
alter table public.technique_points   enable row level security;
alter table public.technique_materiel enable row level security;

create policy technique_rider_lecture on public.technique_rider for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_rider_ajout on public.technique_rider for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy technique_rider_modif on public.technique_rider for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
-- Pas de suppression de la ligne du rider (voir droits.technique_rider_garder)

create policy technique_points_lecture on public.technique_points for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_points_ajout on public.technique_points for insert to authenticated
  with check ((select public.peut('technique', 'ecriture')));
create policy technique_points_modif on public.technique_points for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
create policy technique_points_suppr on public.technique_points for delete to authenticated
  using ((select public.peut('technique', 'ecriture')));

create policy technique_materiel_lecture on public.technique_materiel for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_materiel_ajout on public.technique_materiel for insert to authenticated
  with check ((select public.peut('technique', 'ecriture')));
create policy technique_materiel_modif on public.technique_materiel for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
create policy technique_materiel_suppr on public.technique_materiel for delete to authenticated
  using ((select public.peut('technique', 'ecriture')));

-- Journal général : l'historique du rider n'est lu en direct que par l'admin complet ;
-- la rubrique technique le lit par technique_historique()
create policy journal_technique_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('technique_rider', 'technique_points', 'technique_materiel'));

-- ===========================================================================
-- 4. Lectures pour la technique
-- ===========================================================================
-- Le rider de chaque artiste, sans les notes ni les données libres : lignes [intitulé, valeur] de fiche_tech, heures
-- d'arrivée et d'installation (artistes.horaires, format contrôlé). Une ligne ne sort jamais si elle contient un
-- montant (droits.contient_montant, intitulé ou valeur) ou un IBAN, si son intitulé parle d'argent (cachet, contrat,
-- montant, prix, tarif, budget, paiement, facture, devis, coût, frais, défraiement, rémunération, acompte, honoraires,
-- indemnité, salaire, per diem, Guso, IBAN), ou si sa valeur en parle (cachet, défraiement, rémunération, acompte,
-- honoraires, paiement, facture, salaire, per diem, Guso, IBAN). Mieux vaut masquer une ligne que laisser sortir un montant.
-- Les filtres portent sur le texte complet ; il n'est raccourci (intitulé 160 caractères, valeur 2000) qu'à la sortie,
-- sinon un « € » placé après le 2000e caractère, ou un « cachet » après le 160e, laisserait sortir le chiffre seul.
-- Pour la technique et la rubrique artistes ; vide pour les autres. Le passage et les balances : artistes_liste().
create or replace function public.artistes_fiches_tech()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               arrivee text, installation text, fiche_tech jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut, a.scene, a.ordre,
         case when a.horaires ->> 'arr' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'arr' end,
         case when a.horaires ->> 'inst' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'inst' end,
         coalesce((
           select jsonb_agg(jsonb_build_array(left(l.intitule, 160), left(l.valeur, 2000)) order by l.n)
             from (select btrim(r.ligne ->> 0) as intitule, btrim(r.ligne ->> 1) as valeur, r.n
                     from jsonb_array_elements(case when jsonb_typeof(a.fiche_tech) = 'array' then a.fiche_tech else '[]'::jsonb end)
                          with ordinality as r(ligne, n)
                    where jsonb_typeof(r.ligne) = 'array'
                      and jsonb_typeof(r.ligne -> 0) = 'string'
                      and jsonb_typeof(r.ligne -> 1) = 'string'
                      and r.n <= 80) as l
            where l.intitule <> ''
              and l.intitule !~* ('(cachet|contrat|montant|prix|tarif|budget|paiement|factur|guso|iban|devis|\mco[uû]ts?\M|\mfrais\M'
                                  || '|d[ée]fraiement|r[ée]mun[ée]ration|acompte|honoraire|indemnit|salaire|per[ -]?diem)')
              and l.valeur !~* '(cachet|d[ée]fraiement|r[ée]mun[ée]ration|acompte|honoraire|paiement|factur|guso|iban|salaire|per[ -]?diem)'
              and not droits.contient_montant(l.intitule || ' ' || l.valeur)
              and not droits.contient_iban(l.intitule || ' ' || l.valeur)), '[]'::jsonb)
    from public.artistes a
   where droits.peut('technique', 'lecture') or droits.peut('artistes', 'lecture')
   order by a.ordre, a.nom
$$;

-- Bilan de puissance : kW des emplacements du plan publié (statut autre que « retiré »), par hall et par type
-- (exposant, partenaire, activation, loge, bar, autre), et, en type « technique », le matériel du rider qui a une
-- puissance (hors « sans objet »). nombre = emplacements dans le plan ; avec_kw / sans_kw = puissance renseignée ou
-- non dans ImplantCAD ; kw = somme ; hors_plan = emplacements attribués sortis du plan (non comptés).
-- Jamais d'exposant ni de montant. Lignes des emplacements : technique et plan (qui lit déjà les emplacements) ;
-- lignes « technique » (matériel du rider) : technique seulement. Vide pour les autres.
-- À comparer à technique_rider.capacites_kw (ex. le Hall A).
create or replace function public.technique_puissance()
returns table (hall text, type text, nombre int, avec_kw int, sans_kw int, kw numeric, hors_plan int)
language sql
stable
security definer
set search_path = ''
as $$
  select x.hall, x.type, x.nombre, x.avec_kw, x.sans_kw, x.kw, x.hors_plan
    from (
      select e.hall, e.type,
             (count(*) filter (where not e.hors_plan))::int as nombre,
             (count(*) filter (where not e.hors_plan and e.kw is not null))::int as avec_kw,
             (count(*) filter (where not e.hors_plan and e.kw is null))::int as sans_kw,
             coalesce(sum(e.kw) filter (where not e.hors_plan), 0)::numeric as kw,
             (count(*) filter (where e.hors_plan))::int as hors_plan
        from public.emplacements e
       where e.statut <> 'retire'
         and ((select droits.peut('technique', 'lecture')) or (select droits.peut('plan', 'lecture')))
       group by e.hall, e.type
      union all
      select m.hall, 'technique', count(*)::int, count(*)::int, 0, sum(m.kw)::numeric, 0
        from public.technique_materiel m
       where m.kw is not null and m.statut <> 'sans_objet'
         and (select droits.peut('technique', 'lecture'))
       group by m.hall
    ) as x
   order by x.hall, x.type
$$;

-- L'historique du rider pour la rubrique technique ; vide pour les autres. Sections : technique_points, technique_materiel,
-- technique_rider (état et capacités) et outils_docs pour le document de la direction technique (outils_docs
-- « technique-rider » : détails { outil, chemin, doc_id, version }, sans le contenu), qui crée aussi une version du rider.
create or replace function public.technique_historique(p_limite integer default 100)
returns table (le timestamptz, qui text, action text, section text, details jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select j.le, j.qui, j.action, j.section, j.details
    from public.journal j
   where (j.section in ('technique_rider', 'technique_points', 'technique_materiel')
          or (j.section = 'outils_docs' and j.details ->> 'outil' = 'technique-rider'))
     and (select droits.peut('technique', 'lecture'))
   order by j.le desc, j.id desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500)
$$;

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.technique_refuser(text), droits.technique_points_controler(),
  droits.technique_materiel_controler(), droits.technique_rider_avant(), droits.technique_nouvelle_version(),
  droits.technique_journal(), droits.technique_artiste_supprime(), droits.technique_rider_garder()
  from public, anon, authenticated;
-- Fonction pure, sans données : utilisable par les contrôles des autres rubriques (comme droits.contient_iban)
revoke execute on function droits.contient_montant(text) from public, anon;
grant execute on function droits.contient_montant(text) to authenticated, service_role;
revoke execute on function public.artistes_fiches_tech(), public.technique_puissance(),
  public.technique_historique(integer) from public, anon;
grant execute on function public.artistes_fiches_tech(), public.technique_puissance(),
  public.technique_historique(integer) to authenticated, service_role;

-- Droits des tables (début)
-- En production, Supabase donne par défaut tous les droits à authenticated sur une nouvelle table de public (la
-- migration 20261209224207 ne les retire que pour anon) : DELETE, TRUNCATE (que RLS ne filtre pas, et qui ne passe ni
-- par le journal ni par la version), REFERENCES, TRIGGER. On retire tout, puis on rend seulement ce que prévoit la
-- conception (les règles RLS ci-dessus choisissent ensuite les lignes) :
--   technique_rider     lecture, ajout (admin complet, si la ligne manquait), modification ; jamais DELETE ni TRUNCATE
--   technique_points    lecture, ajout, modification, suppression ligne à ligne ; jamais TRUNCATE
--   technique_materiel  pareil
revoke all on public.technique_rider, public.technique_points, public.technique_materiel from public, anon, authenticated;
grant select, insert, update on public.technique_rider to authenticated;
grant select, insert, update, delete on public.technique_points, public.technique_materiel to authenticated;
grant all on public.technique_rider, public.technique_points, public.technique_materiel to service_role;
-- Droits des tables (fin)

alter publication supabase_realtime add table public.technique_rider, public.technique_points, public.technique_materiel;

-- ======================================================================
-- 20261212050000_pointage_accueil.sql
-- ======================================================================
-- FLORE 2027 · QG · Pointage du jour J : fonctions atomiques et droit « accueil »
-- Mode accueil de l'onglet Invitations (#/invitations/accueil, assets/accueil.js du dépôt flore-admin).
--
-- Pourquoi (audit du 11/12/2026) :
--   1. Le pointage était calculé sur la tablette, puis la ligne réécrite en entier (arrives = déjà + n, historique
--      remplacé). Deux tablettes qui pointent la même invitation à quelques secondes d'écart : la dernière écriture
--      écrase l'autre, une arrivée est perdue. Avec un réseau lent (hall le jour J), le cas devient fréquent.
--   2. Après une coupure réseau, une tablette renvoie ses gestes : sans identifiant, un même pointage compte deux fois.
--   3. Pour pointer, une personne d'accueil devait avoir Invitations en écriture : elle pouvait aussi supprimer,
--      renommer, changer les zones et les zones par défaut de tout le monde.
--
-- Ce que fait cette migration :
--   invitation_pointer(id, nombre, pointage, le)     ajoute des arrivées dans la base (incrément et historique),
--                                                    refuse au-delà des places
--   invitation_annuler_derniere(id, pointage, annule) retire la dernière arrivée, ou une arrivée précise
--   accreditation_pointer(id, arrive, pointage, le)  arrivée (vrai) ou annulation (faux) d'une personne accréditée
--   accueil_lire()                                   la liste du mode accueil : nom, catégorie, structure, places,
--                                                    arrivées, zones ; jamais une note, un e-mail ni un montant
--   pointages                                        un geste par ligne, avec l'identifiant donné par la tablette :
--                                                    un geste renvoyé deux fois n'est compté qu'une fois ; diffusé
--                                                    en temps réel aux tablettes (aucun e-mail dans cette table)
--   cible « accueil » de la rubrique invitations     pointer et lire la liste du mode accueil, rien d'autre : ni
--                                                    ajout, ni suppression, ni renommage, ni zones, ni règles
--
-- Les règles d'accès des tables invites, accreditations et accreditations_regles ne changent pas : elles demandent
-- un accès à toute la rubrique invitations (peut sans cible), qu'un accès « accueil » ne donne pas.
-- L'ancien chemin (mise à jour directe de la table par l'écran actuel) reste possible pour l'écriture complète des
-- invitations, le temps que l'écran passe aux fonctions. Qui a pointé : journal de la base (admin complet).
-- Aucun envoi : ajouter quelqu'un dans l'onglet Accès n'envoie rien. Aucune donnée réelle ici (dépôt public).

-- ===========================================================================
-- 1. Le droit « accueil » : seule cible admise sur la rubrique invitations
-- ===========================================================================
alter table public.acces drop constraint if exists acces_invitations_cible;
alter table public.acces add constraint acces_invitations_cible
  check (rubrique <> 'invitations' or cible is null or cible = 'accueil');

-- ===========================================================================
-- 2. Pointages : un geste de la tablette par ligne
-- ===========================================================================
create table public.pointages (
  id               uuid primary key,                                   -- identifiant donné par la tablette, un par geste
  seq              bigint generated always as identity unique,         -- ordre d'enregistrement (croissant par fiche)
  invite_id        uuid references public.invites (id) on delete cascade,
  accreditation_id uuid references public.accreditations (id) on delete cascade,
  genre            text generated always as (case when invite_id is not null then 'invitation' else 'accreditation' end) stored,
  action           text not null check (action in ('arrivee', 'annulation')),
  nombre           integer not null check (nombre between 0 and 500),  -- personnes arrivées ou annulées (0 : déjà fait)
  annule           uuid,                                               -- l'arrivée annulée, si on la connaît
  arrives_apres    integer not null check (arrives_apres between 0 and 500),
  places           integer not null check (places between 0 and 500),
  le               timestamptz not null,                               -- heure du geste (celle de la tablette pour une arrivée)
  enregistre_le    timestamptz not null default now(),
  check (num_nonnulls(invite_id, accreditation_id) = 1)
);
create index pointages_invite on public.pointages (invite_id) where invite_id is not null;
create index pointages_accreditation on public.pointages (accreditation_id) where accreditation_id is not null;
create index pointages_annule on public.pointages (annule) where annule is not null;

alter table public.pointages enable row level security;
-- Lecture : l'accueil, la rubrique invitations (lecture ou écriture) et l'admin complet. Aucune écriture directe.
create policy pointages_lecture on public.pointages for select to authenticated
  using ((select public.peut('invitations', 'lecture', 'accueil')));

revoke all on table public.pointages from public, anon;
grant select on public.pointages to authenticated;
grant all on public.pointages to service_role;

-- ===========================================================================
-- 3. Outils internes (schéma droits, jamais appelables directement)
-- ===========================================================================

-- Pointer : accueil ou invitations en écriture (ou admin complet). Renvoie l'auteur, pour le journal.
create or replace function droits.accueil_ecrire()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not droits.peut('invitations', 'ecriture', 'accueil') then
    raise exception 'Accès refusé : le pointage demande le droit Accueil (ou Invitations en écriture).' using errcode = '42501';
  end if;
  return coalesce(public.email_connecte(), 'claude');
end;
$$;

-- Heure d'une arrivée : celle de la tablette (geste mis en attente pendant une coupure), jamais dans le futur,
-- ramenée à maintenant si elle manque ou date de plus de 24 h
create or replace function droits.accueil_heure(p_le timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case when p_le is null or p_le < now() - interval '24 hours' then now() else least(p_le, now()) end
$$;

-- Historique d'une invitation remis au propre : entrées { n, le, p } valables, somme des n égale au nombre
-- d'arrivées (une ancienne écriture directe sans historique donne une entrée « n arrivées à present_le »),
-- au plus 30 entrées (les deux plus anciennes réunies, à l'heure de la première)
create or replace function droits.invites_historique(p_arrives integer, p_present timestamptz, p_h jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_h  jsonb := '[]'::jsonb;
  v_s  integer := 0;
  v_a  integer := greatest(coalesce(p_arrives, 0), 0);
  v_e  jsonb;
  v_n  integer;
  v_le timestamptz;
  v_p  text;
begin
  for v_e in select x.e from jsonb_array_elements(case when jsonb_typeof(p_h) = 'array' then p_h else '[]'::jsonb end) as x(e) loop
    continue when jsonb_typeof(v_e) <> 'object';
    v_n := null; v_le := null;
    begin
      v_n  := (v_e ->> 'n')::integer;
      v_le := (v_e ->> 'le')::timestamptz;
    exception when others then
      continue;
    end;
    continue when v_n is null or v_n < 1;
    v_p := case when (v_e ->> 'p') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then lower(v_e ->> 'p') end;
    v_h := v_h || jsonb_build_array(jsonb_build_object('n', v_n, 'le', v_le)
                                    || case when v_p is null then '{}'::jsonb else jsonb_build_object('p', v_p) end);
    v_s := v_s + v_n;
  end loop;

  if v_s < v_a then
    v_h := jsonb_build_array(jsonb_build_object('n', v_a - v_s, 'le', p_present)) || v_h;
  end if;
  while v_s > v_a and jsonb_array_length(v_h) > 0 loop
    v_n := (v_h -> 0 ->> 'n')::integer;
    if v_n <= v_s - v_a then
      v_h := v_h - 0;
      v_s := v_s - v_n;
    else
      v_h := jsonb_set(v_h, '{0,n}', to_jsonb(v_n - (v_s - v_a)));
      v_s := v_a;
    end if;
  end loop;
  while jsonb_array_length(v_h) > 30 loop
    v_h := jsonb_build_array(jsonb_build_object('n', (v_h -> 0 ->> 'n')::integer + (v_h -> 1 ->> 'n')::integer,
                                                'le', v_h -> 0 -> 'le'))
           || (v_h - 0 - 0);
  end loop;
  return v_h;
end;
$$;

-- Les lignes du mode accueil (toutes, ou une seule par son identifiant). Champs : genre, id, categorie, nom,
-- structure, role, places, arrives, zones, present_le, arrivees, seq. Jamais : note, partenaire_id, confirme,
-- source, maj_par, arrive_par (e-mails), montant. Une invitation donne la zone Public.
create or replace function droits.accueil_lignes(p_id uuid default null)
returns setof jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'genre', 'invitation', 'id', i.id, 'categorie', i.type, 'nom', i.nom,
           'structure', coalesce(i.structure, p.nom), 'role', null,
           'places', i.places, 'arrives', i.arrives,
           'zones', to_jsonb(droits.zones_normaliser(array['public'])),
           'present_le', i.present_le,
           'arrivees', droits.invites_historique(i.arrives, i.present_le, i.arrivees),
           'seq', coalesce((select max(t.seq) from public.pointages t where t.invite_id = i.id), 0))
    from public.invites i
    left join public.partenaires p on p.id = i.partenaire_id
   where p_id is null or i.id = p_id
  union all
  select jsonb_build_object(
           'genre', 'accreditation', 'id', a.id, 'categorie', a.type, 'nom', a.nom,
           'structure', a.structure, 'role', a.role,
           'places', 1, 'arrives', case when a.arrive_le is null then 0 else 1 end,
           'zones', to_jsonb(a.zones),
           'present_le', a.arrive_le,
           'arrivees', case when a.arrive_le is null then '[]'::jsonb
                            else jsonb_build_array(jsonb_build_object('n', 1, 'le', a.arrive_le)) end,
           'seq', coalesce((select max(t.seq) from public.pointages t where t.accreditation_id = a.id), 0))
    from public.accreditations a
   where (p_id is null and a.retiree_le is null) or a.id = p_id
$$;

-- Ce geste est-il déjà arrivé ? Vrai : déjà enregistré (rejeu, rien ne change). Erreur : identifiant déjà pris
-- par un autre geste (autre fiche ou autre action).
create or replace function droits.pointage_recu(p_pointage uuid, p_invite uuid, p_accreditation uuid, p_action text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.pointages;
begin
  select * into v from public.pointages where id = p_pointage;
  if not found then
    return false;
  end if;
  if v.invite_id is distinct from p_invite or v.accreditation_id is distinct from p_accreditation or v.action <> p_action then
    raise exception 'Cet identifiant de pointage a déjà servi pour un autre geste.' using errcode = '23505';
  end if;
  return true;
end;
$$;

-- Réponse des fonctions de pointage : le geste et la ligne à jour (même forme que accueil_lire)
create or replace function droits.pointage_resultat(p_pointage uuid, p_rejeu boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'pointage', t.id, 'rejeu', p_rejeu, 'deja', t.nombre = 0, 'action', t.action, 'nombre', t.nombre,
           'le', t.le, 'seq', t.seq,
           'ligne', (select x.l from droits.accueil_lignes(coalesce(t.invite_id, t.accreditation_id)) as x(l) limit 1))
    from public.pointages t
   where t.id = p_pointage
$$;

-- ===========================================================================
-- 4. Fonctions du mode accueil
-- ===========================================================================

-- accueil_lire() : toute la liste en un appel (une seule requête sur un réseau lent, aucune limite de lignes).
-- { lu_le, ecriture, zones: [{ code, libelle, couleur }], personnes: [ligne, …] } ; triée par nom.
create or replace function public.accueil_lire()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not droits.peut('invitations', 'lecture', 'accueil') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'lu_le', now(),
    'ecriture', droits.peut('invitations', 'ecriture', 'accueil'),
    'zones', (select coalesce(jsonb_agg(jsonb_build_object('code', z.code, 'libelle', z.libelle, 'couleur', z.couleur)
                                        order by z.ordre, z.code), '[]'::jsonb)
                from public.zones z),
    'personnes', (select coalesce(jsonb_agg(x.l order by lower(x.l ->> 'nom'), x.l ->> 'id'), '[]'::jsonb)
                    from droits.accueil_lignes(null) as x(l)));
end;
$$;

-- invitation_pointer(id, nombre, pointage, le) : nombre personnes de cette invitation arrivent.
-- Incrément et historique faits dans la base, sur la ligne verrouillée : deux tablettes ne s'écrasent jamais.
-- pointage : identifiant unique du geste, choisi par la tablette (renvoyé tel quel après une coupure : compté une fois).
-- le : heure du geste sur la tablette (facultatif). Refus au-delà des places.
create or replace function public.invitation_pointer(p_id uuid, p_nombre integer, p_pointage uuid, p_le timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := droits.accueil_ecrire();
  v_le    timestamptz := droits.accueil_heure(p_le);
  v_i     public.invites;
  v_reste integer;
  v_h     jsonb;
begin
  if p_pointage is null then
    raise exception 'Identifiant de pointage manquant.' using errcode = '22023';
  end if;
  select * into v_i from public.invites where id = p_id for update;
  if not found then
    raise exception 'Invitation introuvable.' using errcode = 'P0002';
  end if;
  if droits.pointage_recu(p_pointage, p_id, null, 'arrivee') then
    return droits.pointage_resultat(p_pointage, true);
  end if;
  if p_nombre is null or p_nombre < 1 or p_nombre > 500 then
    raise exception 'Indiquez un nombre de personnes entre 1 et 500.' using errcode = '22023';
  end if;
  v_reste := v_i.places - v_i.arrives;
  if p_nombre > v_reste then
    if v_i.places <= 0 then
      raise exception 'Cette invitation ne compte aucune place.' using errcode = '23514';
    elsif v_reste <= 0 then
      raise exception 'Toutes les places de cette invitation sont déjà pointées (% sur %).', v_i.arrives, v_i.places
        using errcode = '23514';
    elsif v_i.arrives = 0 then
      raise exception 'Cette invitation compte seulement %.', v_i.places || case when v_i.places > 1 then ' places' else ' place' end
        using errcode = '23514';
    else
      raise exception 'Il reste % sur cette invitation (% sur % déjà arrivées).',
        v_reste || case when v_reste > 1 then ' places' else ' place' end, v_i.arrives, v_i.places
        using errcode = '23514';
    end if;
  end if;

  v_h := droits.invites_historique(v_i.arrives, v_i.present_le, v_i.arrivees)
         || jsonb_build_array(jsonb_build_object('n', p_nombre, 'le', v_le, 'p', p_pointage));
  v_h := droits.invites_historique(v_i.arrives + p_nombre, v_i.present_le, v_h);

  perform set_config('flore.qui', v_qui, true);
  update public.invites
     set arrives    = v_i.arrives + p_nombre,
         present_le = least(coalesce(v_i.present_le, v_le), v_le),
         arrivees   = v_h
   where id = p_id;
  insert into public.pointages (id, invite_id, action, nombre, arrives_apres, places, le)
  values (p_pointage, p_id, 'arrivee', p_nombre, v_i.arrives + p_nombre, v_i.places, v_le);
  return droits.pointage_resultat(p_pointage, false);
end;
$$;

-- invitation_annuler_derniere(id, pointage, annule) : retire la dernière arrivée de l'invitation, ou l'arrivée
-- « annule » (identifiant du pointage d'origine) si on la donne : une tablette annule alors son propre geste,
-- même si une autre a pointé entre-temps. Arrivée déjà annulée : rien ne change (« deja »).
create or replace function public.invitation_annuler_derniere(p_id uuid, p_pointage uuid, p_annule uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := droits.accueil_ecrire();
  v_i       public.invites;
  v_h       jsonb;
  v_k       integer;
  v_e       jsonb;
  v_n       integer;
  v_present timestamptz;
begin
  if p_pointage is null then
    raise exception 'Identifiant de pointage manquant.' using errcode = '22023';
  end if;
  select * into v_i from public.invites where id = p_id for update;
  if not found then
    raise exception 'Invitation introuvable.' using errcode = 'P0002';
  end if;
  if droits.pointage_recu(p_pointage, p_id, null, 'annulation') then
    return droits.pointage_resultat(p_pointage, true);
  end if;

  v_h := droits.invites_historique(v_i.arrives, v_i.present_le, v_i.arrivees);
  if p_annule is not null then
    select (x.o - 1)::integer into v_k
      from jsonb_array_elements(v_h) with ordinality as x(e, o)
     where x.e ->> 'p' = p_annule::text
     limit 1;
    if v_k is null then
      if exists (select 1 from public.pointages t where t.invite_id = p_id and t.annule = p_annule) then
        insert into public.pointages (id, invite_id, action, nombre, annule, arrives_apres, places, le)
        values (p_pointage, p_id, 'annulation', 0, p_annule, v_i.arrives, v_i.places, now());
        return droits.pointage_resultat(p_pointage, false);
      end if;
      raise exception 'Cette arrivée n''est plus dans l''historique de l''invitation.' using errcode = 'P0002';
    end if;
  else
    if jsonb_array_length(v_h) = 0 then
      raise exception 'Aucune arrivée à annuler sur cette invitation.' using errcode = 'P0002';
    end if;
    v_k := jsonb_array_length(v_h) - 1;
  end if;

  v_e := v_h -> v_k;
  v_n := (v_e ->> 'n')::integer;
  v_h := v_h - v_k;
  select min((x.e ->> 'le')::timestamptz) into v_present
    from jsonb_array_elements(v_h) as x(e)
   where x.e ->> 'le' is not null;

  perform set_config('flore.qui', v_qui, true);
  update public.invites
     set arrives    = v_i.arrives - v_n,
         present_le = case when v_i.arrives - v_n = 0 then null else coalesce(v_present, v_i.present_le) end,
         arrivees   = v_h
   where id = p_id;
  insert into public.pointages (id, invite_id, action, nombre, annule, arrives_apres, places, le)
  values (p_pointage, p_id, 'annulation', v_n, (v_e ->> 'p')::uuid, v_i.arrives - v_n, v_i.places, now());
  return droits.pointage_resultat(p_pointage, false);
end;
$$;

-- accreditation_pointer(id, arrive, pointage, le) : vrai = la personne arrive, faux = son arrivée est annulée.
-- Déjà dans l'état demandé (une autre tablette l'a fait) : rien ne change (« deja »), le geste est noté.
create or replace function public.accreditation_pointer(p_id uuid, p_arrive boolean, p_pointage uuid, p_le timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui    text := droits.accueil_ecrire();
  v_le     timestamptz := droits.accueil_heure(p_le);
  v_a      public.accreditations;
  v_action text;
  v_annule uuid;
begin
  if p_pointage is null then
    raise exception 'Identifiant de pointage manquant.' using errcode = '22023';
  end if;
  if p_arrive is null then
    raise exception 'Indiquez l''arrivée (vrai) ou son annulation (faux).' using errcode = '22023';
  end if;
  v_action := case when p_arrive then 'arrivee' else 'annulation' end;
  select * into v_a from public.accreditations where id = p_id for update;
  if not found then
    raise exception 'Accréditation introuvable.' using errcode = 'P0002';
  end if;
  if droits.pointage_recu(p_pointage, null, p_id, v_action) then
    return droits.pointage_resultat(p_pointage, true);
  end if;

  if p_arrive = (v_a.arrive_le is not null) then
    insert into public.pointages (id, accreditation_id, action, nombre, arrives_apres, places, le)
    values (p_pointage, p_id, v_action, 0, case when v_a.arrive_le is null then 0 else 1 end, 1,
            case when p_arrive then v_le else now() end);
    return droits.pointage_resultat(p_pointage, false);
  end if;
  if p_arrive and v_a.retiree_le is not null then
    raise exception 'Cette personne n''est plus accréditée.' using errcode = '23514';
  end if;
  if not p_arrive then
    select t.id into v_annule
      from public.pointages t
     where t.accreditation_id = p_id and t.action = 'arrivee' and t.nombre > 0
     order by t.seq desc
     limit 1;
  end if;

  perform set_config('flore.qui', v_qui, true);
  update public.accreditations set arrive_le = case when p_arrive then v_le end where id = p_id;
  insert into public.pointages (id, accreditation_id, action, nombre, annule, arrives_apres, places, le)
  values (p_pointage, p_id, v_action, 1, v_annule, case when p_arrive then 1 else 0 end, 1,
          case when p_arrive then v_le else now() end);
  return droits.pointage_resultat(p_pointage, false);
end;
$$;

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.accueil_ecrire(), droits.accueil_heure(timestamptz),
  droits.invites_historique(integer, timestamptz, jsonb), droits.accueil_lignes(uuid),
  droits.pointage_recu(uuid, uuid, uuid, text), droits.pointage_resultat(uuid, boolean)
  from public, anon, authenticated;
revoke execute on function public.accueil_lire(), public.invitation_pointer(uuid, integer, uuid, timestamptz),
  public.invitation_annuler_derniere(uuid, uuid, uuid), public.accreditation_pointer(uuid, boolean, uuid, timestamptz)
  from public, anon;
grant execute on function public.accueil_lire(), public.invitation_pointer(uuid, integer, uuid, timestamptz),
  public.invitation_annuler_derniere(uuid, uuid, uuid), public.accreditation_pointer(uuid, boolean, uuid, timestamptz)
  to authenticated, service_role;

-- Chaque geste arrive en direct sur les autres tablettes (lecture soumise à la règle pointages_lecture)
alter publication supabase_realtime add table public.pointages;

-- ======================================================================
-- 20261212060000_journal_fiches.sql
-- ======================================================================
-- FLORE 2027 · QG · Journal sur chaque fiche : qui a fait quoi, et quand
-- Pourquoi (audits Transverse et Partenaires du 11/12/2026) : le brief veut un « journal visible sur chaque fiche ».
-- La base note déjà presque tout dans public.journal, mais :
--   1. ces lignes ne se lisent que par l'admin complet (règles restrictives par section) ou par toute la rubrique
--      exposants : un membre qui suit un partenaire, un artiste ou une note de frais ne voit jamais l'historique de
--      ce qu'il gère, et l'écran devrait recoller lui-même les lignes de la fiche (livrables, documents, coûts…) ;
--   2. quatre tables qu'on modifie depuis le QG n'ont aucun journal : zones d'accès, catalogue des options (prix),
--      guide exposant, ressources à lire.
--
--   journal_fiche(section, cle, limite)
--                    l'historique d'UNE fiche, du plus récent au plus ancien (50 lignes par défaut, 500 au plus) :
--                    partenaire, artiste, note_de_frais, invitation, accreditation, emplacement, exposant, zone, option.
--                    Règle : AUCUN élargissement. Chaque source de la fiche suit exactement la règle de lecture de
--                    SA table (peut) : un responsable ciblé sur un partenaire voit ce partenaire seulement (et pas la
--                    mise en place, réservée à toute la rubrique comme l'outil qui la range), la logistique des
--                    artistes ne voit ni les coûts ni les contrats, la technique voit les riders, l'historique d'un
--                    exposant demande toute la rubrique exposants (comme la lecture du journal), etc.
--                    Un élément rattaché (livrable, document, invitation, coût) qui change de fiche ou de catégorie :
--                    chaque ligne compte pour la fiche (et la catégorie) qu'il avait À CE MOMENT ; l'ancienne fiche
--                    garde seulement « Livrable modifié : partenaire », sans rien de la nouvelle.
--                    Fiche renommée : les droits se vérifient sur le slug actuel (l'ancien slug ne rouvre rien) ;
--                    fiche supprimée : sur son dernier slug.
--                    SANS MONTANTS pour qui n'a pas la compta (ni, pour un artiste, artistes_contrats) : les clés de
--                    montant sont retirées des détails à tous les niveaux et les montants écrits dans un texte
--                    (« 3 000 € HT », espaces insécables comprises) deviennent « (montant masqué) ». Les noms des
--                    champs changés restent (comme le journal des notes de frais) : on sait que le montant a
--                    changé, jamais sa valeur.
--                    SANS ADRESSES pour qui n'est pas admin complet (la table membres lui est fermée) : qui est vide
--                    (sauf ses propres lignes) et les champs d'auteur (maj_par, par…) sont retirés ; qui_nom suffit.
--                    Rend aussi, prêts à afficher en français : le nom de la personne, ce qui s'est passé
--                    (« Livrable modifié : statut, note ») et l'élément concerné (titre du document, libellé…).
--   Journal ajouté   zones, options_catalogue, guide_exposant, ressources : une ligne par ajout, modification ou
--                    suppression (champs changés, sans recopier la géométrie d'une zone ni le texte d'une section).
--   Inventaire       toutes les autres tables de fiches avaient déjà leur journal. Restent volontairement sans :
--                    association_rib (jamais d'IBAN au journal), signatures (inaltérables ; la signature et sa
--                    suppression sont déjà notées), versions des documents (partenaires_docs_versions,
--                    documents_a_signer_versions : le document lui-même est journalisé), dossiers_archives
--                    (instantané de fin d'édition), notifications (file d'envoi technique), tables de l'espace
--                    Ainterexpo (leur propre journal champ par champ, ainterexpo_journal), journal lui-même.
-- Aucune table métier ne change : seuls quatre déclencheurs s'ajoutent. Les règles d'accès au journal (lecture
-- directe) ne changent pas. Le journal n'est pas diffusé en temps réel : l'écran relit journal_fiche() quand la
-- table de la fiche (déjà diffusée) change. Rien pour anon. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Montants : reconnaître une clé de montant, masquer un montant écrit dans un texte
-- ===========================================================================
-- Clés de montant, quelle que soit la table : montant_ht, prix_ht, prix_ht_fige, prix_public, cout_ht, pu_ht,
-- total_ttc, part_flore, tva (taux), deja, q_objectif… ; tva_intra (numéro de TVA) n'en est pas une.
create or replace function droits.journal_cle_montant(p_cle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(p_cle) ~ '^(montant|prix|cout|tarif|cachet|acompte|solde|remise|total|reste|encaisse|chiffre_affaires)(_|$)'
               or lower(p_cle) ~ '(^|_)(ht|ttc)(_|$)'
               or lower(p_cle) in ('tva', 'pu', 'deja', 'q_objectif', 'part_flore', 'part_asso'), false)
$$;

-- « Facture 2 : 3 000 € HT le 15/12 » devient « Facture 2 : (montant masqué) le 15/12 » (€, k€, euros, EUR, HT, TTC).
-- Un nombre = des chiffres, groupés par une espace, un point ou une virgule suivis d'un chiffre. Espaces reconnues,
-- entre les chiffres comme avant l'unité : ordinaire, insécable (U+00A0), fine insécable (U+202F, celle
-- d'Intl.NumberFormat('fr-FR') et des PDF), fine (U+2009) et de chiffre (U+2007), écrites \uXXXX dans l'expression.
-- « le 15/12, 300 € » ne masque que « 300 € » ; une heure (« 18 h ») ou un nombre sans unité (« 3000 », « 6k »)
-- ne sont pas touchés : rien ne les distingue d'une quantité (personnes, abonnés, visiteurs).
create or replace function droits.journal_texte_sans_montant(p_texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(p_texte,
           '[0-9]+([ .,    ][0-9]+)*[[:space:]    ]*(k€|€|euros?\M|eur\M)'
           || '([[:space:]    ]*(ht|ttc)\M)?'
           || '|[0-9]+([ .,    ][0-9]+)*[[:space:]    ]*(ht|ttc)\M'
           || '|€[[:space:]    ]*[0-9]+([ .,    ][0-9]+)*'
           || '([[:space:]    ]*(ht|ttc)\M)?',
           '(montant masqué)', 'gi')
$$;

-- Les détails d'une ligne sans aucun montant : clés retirées à tous les niveaux, textes masqués
create or replace function droits.journal_sans_montants(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  case jsonb_typeof(p)
    when 'object' then
      select coalesce(jsonb_object_agg(e.key, droits.journal_sans_montants(e.value)), '{}'::jsonb) into v_res
        from jsonb_each(p) as e
       where not droits.journal_cle_montant(e.key);
    when 'array' then
      select coalesce(jsonb_agg(droits.journal_sans_montants(a.v) order by a.n), '[]'::jsonb) into v_res
        from jsonb_array_elements(p) with ordinality as a(v, n);
    when 'string' then
      v_res := to_jsonb(droits.journal_texte_sans_montant(p #>> '{}'));
    else
      v_res := p;
  end case;
  return v_res;
end;
$$;

-- Les détails sans adresse d'auteur (maj_par, par, arrive_par, valide_par…), pour qui n'est pas admin complet
create or replace function droits.journal_sans_auteurs(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'object' then
           (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p) as e where e.key !~ '(^|_)par$')
         else p end
$$;

-- ===========================================================================
-- 2. Journal des tables qui n'en avaient pas : zones, options_catalogue, guide_exposant, ressources
-- ===========================================================================
-- Une ligne par ajout, modification ou suppression. Arguments du déclencheur : les colonnes lourdes, jamais recopiées
-- (« (modifié) » à la place de la valeur). Modification : la liste des champs changés est notée (champs).
create or replace function droits.journal_ligne()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui    text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne  jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_lourds text[] := coalesce(tg_argv, '{}'::text[]);
  v_champs jsonb;
  v_det    jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb),
           jsonb_object_agg(n.cle, case when n.cle = any (v_lourds) then '"(modifié)"'::jsonb else n.valeur end)
      into v_champs, v_det
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('cree_le', 'maj_le', 'maj_par')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_det is null then
      return null;   -- réenregistrement à l'identique : rien à noter
    end if;
    v_det := v_det || jsonb_build_object('champs', v_champs);
  else
    v_det := v_ligne - v_lourds - 'cree_le' - 'maj_le' - 'maj_par';
  end if;
  -- De quelle ligne il s'agit (toujours, même si ces champs n'ont pas changé)
  v_det := jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'code', v_ligne -> 'code', 'ancre', v_ligne -> 'ancre',
                                                'libelle', v_ligne -> 'libelle', 'titre', v_ligne -> 'titre')) || v_det;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_det);
  return null;
end;
$$;

create trigger zones_journal after insert or update or delete on public.zones
  for each row execute function droits.journal_ligne('geometrie');
create trigger options_catalogue_journal after insert or update or delete on public.options_catalogue
  for each row execute function droits.journal_ligne();
create trigger guide_exposant_journal after insert or update or delete on public.guide_exposant
  for each row execute function droits.journal_ligne('contenu');
create trigger ressources_journal after insert or update or delete on public.ressources
  for each row execute function droits.journal_ligne();

-- ===========================================================================
-- 3. Lecture en français : qui, quels champs, quoi
-- ===========================================================================
-- Le nom de la personne (membre ou admin) ; Claude, l'exposant, un import ; un libellé sans @ tel quel.
-- Sans nom : l'adresse seulement si p_adresse (admin complet, ou la personne elle-même) ; sinon « Équipe FLORE »
-- (membre ou admin), « L'exposant » (adresse de connexion d'un exposant) ou « Ancien compte ».
create or replace function droits.journal_qui_nom(p_qui text, p_adresse boolean default false)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_qui is null then null
    when p_qui = 'claude' then 'Claude'
    when p_qui = 'exposant' then 'L''exposant'
    when p_qui like 'import%' then 'Import'
    when position('@' in p_qui) = 0 then p_qui
    else coalesce((select nullif(btrim(m.nom), '') from public.membres m where m.email = p_qui),
                  (select nullif(btrim(a.nom), '') from public.admins a where a.email = p_qui),
                  case when coalesce(p_adresse, false) then p_qui end,
                  case when exists (select 1 from public.membres m where m.email = p_qui)
                         or exists (select 1 from public.admins a where a.email = p_qui) then 'Équipe FLORE'
                       when exists (select 1 from public.exposants e where p_qui = any (e.emails_acces)) then 'L''exposant'
                       else 'Ancien compte' end)
  end
$$;

-- Les champs changés d'une modification (sans les repères de la ligne, que chaque déclencheur ajoute toujours)
create or replace function droits.journal_champs(p_section text, p_action text, p_details jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_details -> 'champs') = 'array' then
      array(select c from jsonb_array_elements_text(p_details -> 'champs') as c)
    when p_action is distinct from 'modification' or jsonb_typeof(p_details) is distinct from 'object'
         or p_section in ('emplacements', 'implantation') then '{}'::text[]
    else array(
      select k from jsonb_object_keys(p_details) as k
       where k not in ('maj_le', 'maj_par', 'cree_le', 'version', 'derniere_connexion')
         and k <> all (case
               when p_section = 'exposants' then '{}'::text[]
               when p_section in ('membres', 'acces', 'admins') then array['email', 'rubrique', 'cible']
               when p_section in ('accreditations', 'accreditations_regles') then array['id', 'cle', 'nom']
               when p_section = 'artistes_logistique' then array['artiste_id']
               when p_section = 'outils_docs' then array['outil', 'chemin', 'doc_id']
               when p_section in ('produits', 'exposant_options', 'documents', 'demandes', 'relances', 'echanges',
                                  'parametres', 'contenus') then array['id', 'option_code']
               else array['id', 'code', 'slug', 'nom', 'titre'] end)
       order by k)
  end
$$;

-- Le libellé d'un champ, en minuscules (« statut », « montant HT », « quota d'invitations »)
create or replace function droits.journal_champ_libelle(p_champ text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_champ
    when 'statut' then 'statut' when 'note' then 'note' when 'notes' then 'notes' when 'nom' then 'nom'
    when 'titre' then 'titre' when 'libelle' then 'libellé' when 'categorie' then 'catégorie' when 'type' then 'type'
    when 'mois' then 'mois' when 'echeance' then 'échéance' when 'article' then 'article' when 'source' then 'source'
    when 'donnees' then 'détails' when 'ordre' then 'ordre' when 'code' then 'code' when 'slug' then 'identifiant'
    when 'palier' then 'palier' when 'formule' then 'formule' when 'montant_ht' then 'montant HT'
    when 'signe_le' then 'date de signature' when 'annonce_publique' then 'annonce publique'
    when 'annonce_le' then 'date d''annonce' when 'contact_nom' then 'contact' when 'contact_email' then 'e-mail du contact'
    when 'couleur' then 'couleur' when 'regles' then 'règles du contrat' when 'invitations_quota' then 'quota d''invitations'
    when 'html' then 'contenu' when 'partenaire_id' then 'partenaire' when 'artiste_id' then 'artiste'
    when 'exposant_id' then 'structure' when 'places' then 'places' when 'confirme' then 'confirmation'
    when 'structure' then 'structure' when 'arrives' then 'arrivées' when 'arrivees' then 'pointage'
    when 'present_le' then 'présence' when 'scene' then 'scène' when 'horaires' then 'horaires'
    when 'fiche_tech' then 'fiche technique' when 'contrat_etat' then 'contrat' when 'paiement_piece' then 'pièce de paiement'
    when 'sans_objet' then 'pièces sans objet' when 'compte' then 'compté au budget' when 'paye_le' then 'date de paiement'
    when 'date_doc' then 'date du document' when 'chemin' then 'fichier' when 'type_mime' then 'format'
    when 'arrivee_date' then 'date d''arrivée' when 'arrivee_heure' then 'heure d''arrivée'
    when 'arrivee_moyen' then 'moyen d''arrivée' when 'arrivee_lieu' then 'lieu d''arrivée'
    when 'depart_date' then 'date de départ' when 'depart_heure' then 'heure de départ'
    when 'depart_moyen' then 'moyen de départ' when 'depart_lieu' then 'lieu de départ'
    when 'loge' then 'loge' when 'repas' then 'repas' when 'regimes' then 'régimes' when 'allergies' then 'allergies'
    when 'hebergement' then 'hébergement' when 'contact_tel' then 'téléphone du contact'
    when 'accompagnants' then 'accompagnants' when 'accompagnants_liste' then 'accompagnants nommés'
    when 'besoins_tech' then 'besoins techniques' when 'arrive_le' then 'arrivée pointée'
    when 'balances_faites_le' then 'balances faites' when 'parti_le' then 'départ pointé'
    when 'numero' then 'numéro' when 'etablie_le' then 'date' when 'demandeur_nom' then 'demandeur'
    when 'demandeur_fonction' then 'fonction du demandeur' when 'demandeur_adresse' then 'adresse du demandeur'
    when 'demandeur_email' then 'e-mail du demandeur' when 'validateur' then 'validateur' when 'periode' then 'période'
    when 'explication' then 'explication' when 'lignes' then 'dépenses' when 'trajets' then 'trajets'
    when 'total_ttc' then 'total TTC' when 'part_flore' then 'part FLORE' when 'part_asso' then 'part association'
    when 'valide_le' then 'date de validation' when 'pdf_chemin' then 'PDF' when 'justificatifs' then 'justificatifs'
    when 'pennylane_exporte_le' then 'export Pennylane' when 'reference_virement' then 'référence du virement'
    when 'iban_masque' then 'compte' when 'origine' then 'origine' when 'ik_cv' then 'barème kilométrique'
    when 'ik_electrique' then 'véhicule électrique' when 'tva' then 'TVA'
    when 'num' then 'numéro' when 'hall' then 'hall' when 'largeur' then 'largeur' when 'profondeur' then 'profondeur'
    when 'surface' then 'surface' when 'phase' then 'phase' when 'eau' then 'eau' when 'kw' then 'puissance'
    when 'x' then 'position' when 'y' then 'position' when 'rotation' then 'position' when 'indice' then 'indice'
    when 'hors_plan' then 'hors plan' when 'zones' then 'zones' when 'zones_manuelles' then 'zones choisies à la main'
    when 'role' then 'rôle' when 'retiree_le' then 'retrait' when 'geometrie' then 'géométrie'
    when 'description' then 'description' when 'prix_ht' then 'prix HT' when 'cout_ht' then 'coût HT'
    when 'unite' then 'unité' when 'quantite_max' then 'quantité maximale' when 'actif' then 'activation'
    when 'ancre' then 'ancre' when 'contenu' then 'texte' when 'espaces' then 'espaces' when 'publie' then 'publication'
    when 'visible_exposant' then 'visible par les exposants' when 'nom_affiche' then 'nom affiché'
    when 'raison_sociale' then 'raison sociale' when 'statut_juridique' then 'statut juridique' when 'siret' then 'SIRET'
    when 'tva_intra' then 'TVA intracommunautaire' when 'responsable' then 'responsable' when 'email' then 'e-mail'
    when 'telephone' then 'téléphone' when 'adresse_facturation' then 'adresse de facturation' when 'ville' then 'ville'
    when 'espace' then 'espace' when 'numero_emplacement' then 'emplacement' when 'etape' then 'étape'
    when 'facture_ticket' then 'paiement de l''emplacement' when 'facture_options' then 'paiement des options'
    when 'couleur_conformite' then 'conformité' when 'couleur_forcee' then 'conformité forcée'
    when 'membre_comite' then 'membre du comité' when 'note_interne' then 'note interne'
    when 'message_flore' then 'message de FLORE' when 'texte_court' then 'présentation courte'
    when 'texte_long' then 'présentation' when 'instagram' then 'Instagram' when 'site' then 'site'
    when 'facebook' then 'Facebook' when 'tiktok' then 'TikTok' when 'equipe' then 'équipe' when 'vehicules' then 'véhicules'
    when 'materiel_apporte' then 'matériel apporté' when 'arrivee' then 'arrivée'
    when 'heure_arrivee_precise' then 'heure d''arrivée' when 'tel_jour_j' then 'téléphone du jour J'
    when 'atelier_partage' then 'atelier partagé' when 'analyse_ou_certification' then 'analyse ou certification'
    when 'declaration_honneur' then 'déclaration sur l''honneur' when 'cgv_acceptees' then 'CGV acceptées'
    when 'acces_ouvert' then 'accès à l''espace' when 'emails_acces' then 'adresses de connexion'
    when 'type_contact' then 'type de contact' when 'categorie_offre' then 'offre' when 'activite' then 'activité'
    when 'dossier' then 'dossier' when 'fiche_site_active' then 'fiche sur le site' when 'fiche_publique' then 'fiche publique'
    when 'fiche_publique_le' then 'fiche publique' when 'fiche_publique_par' then 'fiche publique'
    when 'fiche_site_le' then 'fiche sur le site' when 'fiche_site_par' then 'fiche sur le site'
    when 'place_confirmee_le' then 'place confirmée' when 'code_promo' then 'code promo'
    when 'code_promo_note' then 'note du code promo' when 'produits_verifies_le' then 'produits vérifiés'
    when 'produits_verifies_par' then 'produits vérifiés' when 'contact_public_tel' then 'téléphone public'
    when 'contact_public_email' then 'e-mail public' when 'autorisation_visuels' then 'autorisation des visuels'
    when 'sans_gluten' then 'sans gluten' when 'sans_lactose' then 'sans lactose' when 'vegan' then 'végan'
    when 'allergenes' then 'allergènes' when 'frais' then 'produit frais' when 'composition' then 'composition'
    when 'ingredients' then 'ingrédients' when 'prix_public' then 'prix public' when 'emballe' then 'emballé'
    when 'etiquettes' then 'étiquettes' when 'format_mini' then 'format mini' when 'quantite' then 'quantité'
    when 'option_code' then 'option' when 'prix_ht_fige' then 'prix HT' when 'etat' then 'état'
    when 'commentaire_flore' then 'commentaire de FLORE' when 'valide_jusqu_au' then 'validité'
    when 'nom_original' then 'nom du fichier' when 'reponse' then 'réponse' when 'texte' then 'texte'
    when 'traitee_le' then 'traitement' when 'message' then 'message' when 'motif' then 'motif' when 'objet' then 'objet'
    when 'fonction' then 'fonction' when 'niveau' then 'niveau' when 'cible' then 'cible' when 'rubrique' then 'rubrique'
    when 'source_id' then 'source' when 'source_cle' then 'source' when 'arrive_par' then 'arrivée pointée'
    when 'pu_ht' then 'prix unitaire HT' when 'q_objectif' then 'quantité objectif' when 'deja' then 'déjà réalisé'
    when 'poste' then 'poste' when 'bloc' then 'bloc' when 'date_verrouillage' then 'date de verrouillage'
    when 'formulaire' then 'formulaire' when 'panneau_inclus' then 'panneau inclus' when 'comptes' then 'comptes'
    when 'logo_chemin' then 'logo' when 'aussi' then 'onglets associés' when 'onglet' then 'onglet'
    when 'denomination' then 'dénomination' when 'forme' then 'forme' when 'rna' then 'RNA' when 'siege' then 'siège'
    when 'president' then 'président' when 'code_naf' then 'code NAF' when 'date_creation' then 'date de création'
    when 'objet_social' then 'objet social' when 'derniere_ag_date' then 'date de la dernière AG'
    when 'derniere_ag_intitule' then 'dernière AG' when 'organisme' then 'organisme' when 'reference' then 'référence'
    when 'association_nom' then 'nom de l''association' when 'association_mentions' then 'mentions'
    when 'association_adresse' then 'adresse de l''association' when 'association_email' then 'e-mail de l''association'
    when 'prix_ticket_ht' then 'prix de l''emplacement HT' when 'annonce' then 'annonce'
    when 'date_paiement_emplacement' then 'date de paiement de l''emplacement'
    when 'date_options_figees' then 'date des options figées' when 'date_fiche_figee' then 'date de la fiche figée'
    when 'obligatoire' then 'obligatoire' when 'empreinte' then 'empreinte' when 'pdf_empreinte' then 'PDF'
    else replace(p_champ, '_', ' ')
  end
$$;

-- Ce qui s'est passé, en une ligne : « Livrable modifié : statut, note », « Emplacement attribué »
create or replace function droits.journal_quoi(p_section text, p_action text, p_details jsonb, p_champs text[])
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_nom   text;
  v_fem   boolean;
  v_txt   text;
  v_liste text[];
begin
  -- Gestes nommés
  case p_action
    when 'enregistrement' then
      return case p_section
        when 'identite' then 'Profil enregistré' when 'communication' then 'Communication enregistrée'
        when 'options' then 'Options enregistrées' when 'produits' then 'Produits enregistrés'
        when 'logistique' then 'Logistique enregistrée' when 'document_ajouter' then 'Document déposé'
        when 'document_supprimer' then 'Document retiré' when 'dossier' then 'Dossier enregistré'
        else 'Enregistrement' end;
    when 'demande' then return 'Message envoyé';
    when 'signature' then return 'Document signé';
    when 'echeance_faite' then return 'Échéance faite';
    when 'echeance_a_refaire' then return 'Échéance à refaire';
    else null;
  end case;
  if p_section = 'acces_exposant' then
    return case p_action when 'ajout' then 'Adresse de connexion ajoutée' when 'suppression' then 'Adresse de connexion retirée'
                         else 'Adresse de connexion modifiée' end;
  end if;
  if p_section = 'emplacements' and p_action = 'modification' then
    if p_details ? 'apres_exposant' and not p_details ? 'avant_exposant' then return 'Emplacement attribué'; end if;
    if p_details ? 'avant_exposant' and not p_details ? 'apres_exposant' then return 'Emplacement libéré'; end if;
    if p_details -> 'avant_exposant' is distinct from p_details -> 'apres_exposant' then return 'Emplacement réattribué'; end if;
  end if;

  select x.nom, x.fem into v_nom, v_fem
    from (values
      ('partenaires', 'Fiche partenaire', true), ('partenaires_docs', 'Document', false), ('livrables', 'Livrable', false),
      ('association_docs', 'Document officiel', false), ('invites', 'Invitation', true),
      ('artistes', 'Fiche artiste', true), ('artistes_logistique', 'Logistique', true), ('artistes_docs', 'Document', false),
      ('artistes_couts', 'Coût', false), ('notes_de_frais', 'Note de frais', true), ('emplacements', 'Emplacement', false),
      ('accreditations', 'Accréditation', true), ('zones', 'Zone', true), ('options_catalogue', 'Option', true),
      ('guide_exposant', 'Section du guide', true), ('ressources', 'Ressource', true), ('exposants', 'Fiche', true),
      ('produits', 'Produit', false), ('exposant_options', 'Option', true), ('documents', 'Document', false),
      ('demandes', 'Message', false), ('relances', 'Relance', true), ('echanges', 'Échange', false),
      ('signatures', 'Signature', true), ('acces', 'Accès', false), ('membres', 'Membre', false),
      ('admins', 'Admin', false), ('budget_lignes', 'Ligne du BP', true), ('outils', 'Outil', false),
      ('parametres', 'Réglage', false), ('contenus', 'Texte', false), ('association_infos', 'Identité de l''association', true),
      ('association_demarches', 'Démarche', true), ('notes_de_frais_reglages', 'En-tête des notes de frais', false),
      ('documents_a_signer', 'Document à signer', false), ('implantation', 'Plan en vigueur', false),
      ('accreditations_regles', 'Règle d''accréditation', true)
    ) as x(section, nom, fem)
   where x.section = p_section;
  if p_section = 'outils_docs' then
    v_nom := case p_details ->> 'chemin' when 'mise_en_place' then 'Élément de mise en place'
                                         when 'conferences' then 'Conférence' else 'Document de l''outil' end;
    v_fem := p_details ->> 'chemin' = 'conferences';
  end if;
  v_nom := coalesce(v_nom, 'Fiche');
  v_fem := coalesce(v_fem, true);

  if p_action in ('ajout', 'modification', 'suppression') then
    v_txt := v_nom || ' ' || case p_action when 'ajout' then 'ajouté' when 'modification' then 'modifié' else 'supprimé' end
             || case when v_fem then 'e' else '' end;
  else
    v_txt := upper(left(replace(coalesce(p_action, 'modification'), '_', ' '), 1))
             || substr(replace(coalesce(p_action, 'modification'), '_', ' '), 2);
  end if;

  -- Les champs changés, chacun une fois, dans l'ordre ; au-delà de 5 : « et 1 autre », « et N autres »
  if p_action = 'modification' and cardinality(p_champs) > 0 then
    select array_agg(t.l order by t.n) into v_liste
      from (select l, min(n) as n
              from (select droits.journal_champ_libelle(c) as l, n from unnest(p_champs) with ordinality as u(c, n)) s
             where l is not null group by l) t;
    if cardinality(v_liste) > 5 then
      v_txt := v_txt || ' : ' || array_to_string(v_liste[1:5], ', ') || ' et ' || (cardinality(v_liste) - 5)
               || case when cardinality(v_liste) = 6 then ' autre' else ' autres' end;
    elsif cardinality(v_liste) > 0 then
      v_txt := v_txt || ' : ' || array_to_string(v_liste, ', ');
    end if;
  end if;
  return v_txt;
end;
$$;

-- ===========================================================================
-- 4. Les lignes des éléments rattachés à une fiche (livrables, documents, invitations, coûts), y compris supprimés
-- ===========================================================================
-- Un élément peut changer de fiche (partenaire_id, artiste_id) ou de catégorie (contrat devenu rider) : chaque ligne
-- de son journal compte pour l'état qu'il avait À CE MOMENT, rejoué ligne à ligne. Une ligne d'ajout ou de
-- suppression porte toute la ligne ; une modification porte seulement les champs changés (nouvelle valeur), plus
-- les repères (id, titre, nom). Avant la première ligne qui porte le lien : l'état actuel de la table si le lien
-- n'a jamais changé, l'état de la ligne de suppression s'il s'agit d'elle, sinon inconnu (ligne écartée).
-- Rend, pour la fiche p_parent :
--   les lignes faites quand l'élément lui appartenait (depart = faux) : objet = libellé à ce moment,
--     categorie = catégorie à ce moment, categorie_avant = celle de la ligne précédente (changement de catégorie) ;
--   la ligne qui l'a fait partir vers une autre fiche (depart = vrai) : objet et categorie d'avant le départ.
create or replace function droits.journal_lignes_enfants(p_section text, p_parent uuid)
returns table (jid bigint, le timestamptz, objet text, objet_avant text, categorie text, categorie_avant text, depart boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lien text := case when p_section in ('artistes_docs', 'artistes_couts') then 'artiste_id' else 'partenaire_id' end;
  v_nom  text := case when p_section in ('livrables', 'artistes_couts') then 'libelle'
                      when p_section = 'invites' then 'nom' else 'titre' end;
  v_cat  text := case when p_section in ('partenaires_docs', 'invites') then 'type' else 'categorie' end;
begin
  if p_parent is null or p_section is null
     or p_section not in ('livrables', 'partenaires_docs', 'association_docs', 'invites', 'artistes_docs', 'artistes_couts') then
    return;
  end if;

  return query
    with actuel as (
      select t.id::text as cle, t.partenaire_id as lien, t.libelle as nom, t.categorie as cat
        from public.livrables t where p_section = 'livrables'
      union all
      select t.id::text, t.partenaire_id, t.titre, t.type from public.partenaires_docs t where p_section = 'partenaires_docs'
      union all
      select t.id::text, t.partenaire_id, t.titre, t.categorie from public.association_docs t where p_section = 'association_docs'
      union all
      select t.id::text, t.partenaire_id, t.nom, t.type from public.invites t where p_section = 'invites'
      union all
      select t.id::text, t.artiste_id, t.titre, t.categorie from public.artistes_docs t where p_section = 'artistes_docs'
      union all
      select t.id::text, t.artiste_id, t.libelle, t.categorie from public.artistes_couts t where p_section = 'artistes_couts'
    ),
    -- Les éléments qui ont appartenu à la fiche un jour : aujourd'hui, ou d'après une ligne du journal
    cand as (
      select a.cle from actuel a where a.lien = p_parent
      union
      select j.details ->> 'id' from public.journal j
       where j.section = p_section and j.details ->> v_lien = p_parent::text and j.details ->> 'id' is not null
    ),
    lignes as (
      select j.id as jj, j.le as quand, j.action as act, j.details ->> 'id' as cle,
             j.details ? v_lien as pl, droits.uuid_ou_null(j.details ->> v_lien) as vl,
             j.details ? v_nom as pn, j.details ->> v_nom as vn,
             j.details ? v_cat as pc, j.details ->> v_cat as vc
        from public.journal j
       where j.section = p_section and j.details ->> 'id' in (select c.cle from cand c)
    ),
    -- gl, gn, gc : numéro de la dernière ligne qui a fixé le lien, le libellé, la catégorie (0 : aucune encore)
    groupes as (
      select x.*,
             count(*) filter (where x.pl) over w as gl,
             count(*) filter (where x.pn) over w as gn,
             count(*) filter (where x.pc) over w as gc,
             bool_or(x.pl) over (partition by x.cle) as kl,
             bool_or(x.pc) over (partition by x.cle) as kc,
             first_value(x.act) over (partition by x.cle order by x.pl desc, x.jj) as al1,
             first_value(x.vl) over (partition by x.cle order by x.pl desc, x.jj) as vl1,
             first_value(x.act) over (partition by x.cle order by x.pc desc, x.jj) as ac1,
             first_value(x.vc) over (partition by x.cle order by x.pc desc, x.jj) as vc1,
             first_value(x.vn) over (partition by x.cle order by x.pn desc, x.jj) as vn1
        from lignes x
      window w as (partition by x.cle order by x.jj rows between unbounded preceding and current row)
    ),
    etats as (
      select g.cle, g.jj, g.quand,
             case when g.gl > 0 then first_value(g.vl) over (partition by g.cle, g.gl order by g.jj)
                  when not g.kl then a.lien
                  when g.al1 = 'suppression' then g.vl1 end as lien,
             case when g.gc > 0 then first_value(g.vc) over (partition by g.cle, g.gc order by g.jj)
                  when not g.kc then a.cat
                  when g.ac1 = 'suppression' then g.vc1 end as cat,
             case when g.gn > 0 then first_value(g.vn) over (partition by g.cle, g.gn order by g.jj)
                  else coalesce(g.vn1, a.nom) end as nom
        from groupes g
        left join actuel a on a.cle = g.cle
    ),
    suites as (
      select e.*, lag(e.lien) over p as lien_avant, lag(e.cat) over p as cat_avant, lag(e.nom) over p as nom_avant
        from etats e
      window p as (partition by e.cle order by e.jj)
    )
    select s.jj, s.quand,
           case when s.lien = p_parent then s.nom else s.nom_avant end,
           s.nom_avant,
           case when s.lien = p_parent then s.cat else s.cat_avant end,
           case when s.lien = p_parent then s.cat_avant end,
           s.lien is distinct from p_parent
      from suites s
     where s.lien = p_parent
        or (s.lien_avant = p_parent and s.lien is distinct from p_parent);
end;
$$;

-- ===========================================================================
-- 5. journal_fiche(section, cle, limite) : l'historique d'une fiche, selon les droits de la personne
-- ===========================================================================
-- section : partenaire (cle = slug ou id), artiste (slug ou id), note_de_frais (id ou numéro NDF-AAAA-NNN),
--           invitation (id), accreditation (id), emplacement (numéro ou id), exposant (id ou slug), zone (code),
--           option (code du catalogue). Une fiche supprimée ou renommée se retrouve encore par son journal.
-- Droits (lecture), chacun celui de la table de la source :
--   partenaire     partenaires sur ce partenaire (slug actuel) : fiche, échéances, livrables, documents,
--                  documents officiels liés ; ses invitations avec, en plus, invitations ; la mise en place et les
--                  conférences avec le droit sur l'outil qui les range (toute la rubrique partenaires) ;
--   artiste        artistes (fiche, documents hors contrats), artistes_logistique (logistique),
--                  artistes_contrats (contrats, factures, devis, coûts), compta (coûts), technique (riders) ;
--   note_de_frais  compta ; invitation et accreditation : invitations ;
--   emplacement    plan ou toute la rubrique exposants ; zone : plan, invitations, technique ou exposants ;
--   option         toute la rubrique exposants ;
--   exposant       toute la rubrique exposants (comme la lecture du journal et des échanges) : un accès ciblé sur
--                  un exposant ne lit ni sa note interne ni ses échanges, il n'en lit donc pas l'historique.
-- Montants : seulement avec la compta (et, pour un artiste, artistes_contrats). Adresses (qui, champs *_par) :
-- seulement l'admin complet, ou la personne pour ses propres lignes. Clé secrète : tout.
create or replace function public.journal_fiche(p_section text, p_cle text, p_limite int default 50)
returns table (id bigint, le timestamptz, qui text, qui_nom text, action text, section text,
               quoi text, objet text, champs text[], details jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_fiche    text := lower(btrim(coalesce(p_section, '')));
  v_cle      text := btrim(coalesce(p_cle, ''));
  v_bas      text := lower(btrim(coalesce(p_cle, '')));
  v_lim      int  := least(greatest(coalesce(p_limite, 50), 1), 500);
  v_secrete  boolean := coalesce(current_setting('role', true), '') = 'service_role';
  v_moi      text := public.email_connecte();
  v_complet  boolean;
  v_id       uuid;
  v_txt      text;                 -- slug, numéro ou code de la fiche
  v_ok       boolean := false;     -- la personne voit au moins une source de la fiche
  v_a        boolean := false;     -- droits par source (voir chaque fiche)
  v_b        boolean := false;
  v_c        boolean := false;
  v_montants boolean;
  v_jids     bigint[];
  v_objets   text[];
  v_reduits  text[];               -- ligne réduite : le champ seul (« partenaire_id » : l'élément est parti ailleurs)
begin
  if v_fiche not in ('partenaire', 'artiste', 'note_de_frais', 'invitation', 'accreditation', 'emplacement',
                     'exposant', 'zone', 'option') then
    raise exception 'Type de fiche inconnu : partenaire, artiste, note_de_frais, invitation, accreditation, emplacement, exposant, zone ou option.'
      using errcode = '22023';
  end if;
  if v_cle = '' then
    raise exception 'Indiquez la fiche dont vous voulez l''historique.' using errcode = '22023';
  end if;
  v_complet := v_secrete or public.est_admin_complet();

  -- ---------------------------------------------------------------------
  -- Partenaire : la fiche (échéances comprises), ses livrables, documents, documents officiels liés,
  -- invitations et mise en place
  -- ---------------------------------------------------------------------
  if v_fiche = 'partenaire' then
    select p.id, p.slug into v_id, v_txt from public.partenaires p
     where p.id = droits.uuid_ou_null(v_cle) or p.slug = v_bas limit 1;
    if v_id is null then
      -- Ancien slug ou fiche supprimée : l'identifiant d'après le journal, puis le slug ACTUEL (fiche renommée)
      -- ou, fiche supprimée, son dernier slug : l'ancien slug ne rouvre jamais la fiche
      select droits.uuid_ou_null(j.details ->> 'id') into v_id
        from public.journal j
       where j.section = 'partenaires' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
      if v_id is not null then
        select p.slug into v_txt from public.partenaires p where p.id = v_id;
        if v_txt is null then
          select j.details ->> 'slug' into v_txt
            from public.journal j
           where j.section = 'partenaires' and j.details ->> 'id' = v_id::text and j.details ? 'slug'
           order by j.id desc limit 1;
        end if;
      end if;
    end if;
    v_a := v_secrete or droits.peut('partenaires', 'lecture', coalesce(v_txt, v_bas));
    v_b := v_secrete or droits.peut('invitations', 'lecture');
    v_c := v_secrete or droits.peut_outil('partenaires', 'lecture');
    v_ok := v_a;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.jid order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.objet order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.reduit order by x.le desc, x.jid desc), '{}')
        into v_jids, v_objets, v_reduits
        from (select y.jid, y.le, y.objet, y.reduit from (
                select j.id as jid, j.le, case when j.action like 'echeance%' then j.details ->> 'quoi' end as objet,
                       null::text as reduit
                  from public.journal j
                 where j.section = 'partenaires' and j.details ->> 'id' = v_id::text
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('livrables', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('partenaires_docs', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('association_docs', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('invites', v_id) e
                 where v_b
                union all
                -- Mise en place et conférences (outil « partenaires », donnees.partenaire) : documents présents ;
                -- leurs lignes ne portent que l'adresse du document, jamais son contenu
                select j.id, j.le,
                       coalesce(o.donnees ->> 'libelle', o.donnees ->> 'titre', o.donnees ->> 'sujet', o.donnees ->> 'nom'),
                       null::text
                  from public.outils_docs o
                  join public.journal j on j.section = 'outils_docs' and j.details ->> 'outil' = o.outil
                                       and j.details ->> 'chemin' = o.chemin and j.details ->> 'doc_id' = o.doc_id
                 where v_c and o.outil = 'partenaires' and o.chemin in ('mise_en_place', 'conferences')
                   and o.donnees ->> 'partenaire' = v_id::text
              ) y
              order by y.le desc, y.jid desc
              limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Artiste : la fiche, la logistique, les documents (selon leur catégorie à chaque ligne), les coûts
  -- ---------------------------------------------------------------------
  elsif v_fiche = 'artiste' then
    select a.id, a.slug into v_id, v_txt from public.artistes a
     where a.id = droits.uuid_ou_null(v_cle) or a.slug = v_bas limit 1;
    if v_id is null then
      select droits.uuid_ou_null(j.details ->> 'id'), j.details ->> 'slug' into v_id, v_txt
        from public.journal j
       where j.section = 'artistes' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
    end if;
    v_a := v_secrete or droits.peut('artistes', 'lecture');
    v_b := v_secrete or droits.peut('artistes_logistique', 'lecture');
    v_c := v_secrete or droits.peut('artistes_contrats', 'lecture') or droits.peut('compta', 'lecture');
    v_ok := v_a or v_b or v_c or droits.artistes_doc_permis('rider', 'lecture');
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.jid order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.objet order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.reduit order by x.le desc, x.jid desc), '{}')
        into v_jids, v_objets, v_reduits
        from (select y.jid, y.le, y.objet, y.reduit from (
                select j.id as jid, j.le, null::text as objet, null::text as reduit
                  from public.journal j
                 where v_a and j.section = 'artistes' and j.details ->> 'id' = v_id::text
                union all
                select j.id, j.le, null::text, null::text
                  from public.journal j
                 where (v_a or v_b) and j.section = 'artistes_logistique' and j.details ->> 'artiste_id' = v_id::text
                union all
                -- Documents : la catégorie à chaque ligne décide ; un document sorti des catégories lisibles
                -- (rider devenu contrat) laisse seulement « Document modifié : catégorie »
                select d.jid, d.le, case when d.ok then d.objet else d.objet_avant end,
                       case when d.depart then 'artiste_id' when not d.ok then 'categorie' end
                  from (select e.*, v_secrete or droits.artistes_doc_permis(coalesce(e.categorie, 'contrat'), 'lecture') as ok,
                               e.categorie_avant is not null and droits.artistes_doc_permis(e.categorie_avant, 'lecture') as ok_avant
                          from droits.journal_lignes_enfants('artistes_docs', v_id) e) d
                 where d.ok or (not d.depart and d.ok_avant)
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'artiste_id' end
                  from droits.journal_lignes_enfants('artistes_couts', v_id) e
                 where v_c
              ) y
              order by y.le desc, y.jid desc
              limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Note de frais, invitation, accréditation : la ligne elle-même
  -- ---------------------------------------------------------------------
  elsif v_fiche in ('note_de_frais', 'invitation', 'accreditation') then
    if v_fiche = 'note_de_frais' then
      v_ok := v_secrete or droits.peut('compta', 'lecture');
      select n.id into v_id from public.notes_de_frais n
       where n.id = droits.uuid_ou_null(v_cle) or n.numero = upper(v_cle) limit 1;
      if v_id is null then
        select droits.uuid_ou_null(j.details ->> 'id') into v_id from public.journal j
         where j.section = 'notes_de_frais' and (j.details ->> 'id' = v_bas or j.details ->> 'numero' = upper(v_cle))
         order by j.id desc limit 1;
      end if;
    else
      v_ok := v_secrete or droits.peut('invitations', 'lecture');
      v_id := droits.uuid_ou_null(v_cle);
      if v_id is not null
         and not exists (select 1 from public.invites i where v_fiche = 'invitation' and i.id = v_id)
         and not exists (select 1 from public.accreditations c where v_fiche = 'accreditation' and c.id = v_id)
         and not exists (select 1 from public.journal j
                          where j.section = case v_fiche when 'invitation' then 'invites' else 'accreditations' end
                            and j.details ->> 'id' = v_id::text) then
        v_id := null;
      end if;
    end if;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}') into v_jids
        from (select j.id, j.le from public.journal j
               where j.section = case v_fiche when 'note_de_frais' then 'notes_de_frais'
                                              when 'invitation' then 'invites' else 'accreditations' end
                 and j.details ->> 'id' = v_id::text
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Emplacement (numéro), zone (code), option du catalogue (code)
  -- ---------------------------------------------------------------------
  elsif v_fiche in ('emplacement', 'zone', 'option') then
    if v_fiche = 'emplacement' then
      v_ok := v_secrete or droits.peut('plan', 'lecture') or public.est_admin();
      select m.num into v_txt from public.emplacements m
       where m.id = droits.uuid_ou_null(v_cle) or m.num = upper(v_cle) limit 1;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'emplacements' and j.details ->> 'num' = upper(v_cle)) then
        v_txt := upper(v_cle);
      end if;
    elsif v_fiche = 'zone' then
      v_ok := v_secrete or droits.peut('plan', 'lecture') or droits.peut('invitations', 'lecture')
              or droits.peut('technique', 'lecture') or public.est_admin();
      select z.code into v_txt from public.zones z where z.code = v_bas;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'zones' and j.details ->> 'code' = v_bas) then
        v_txt := v_bas;
      end if;
    else
      v_ok := v_secrete or public.est_admin();
      select o.code into v_txt from public.options_catalogue o where o.code = v_cle or o.code = v_bas limit 1;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'options_catalogue' and j.details ->> 'code' = v_cle) then
        v_txt := v_cle;
      end if;
    end if;
    if v_ok and v_txt is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}') into v_jids
        from (select j.id, j.le from public.journal j
               where (v_fiche = 'emplacement' and j.section = 'emplacements' and j.details ->> 'num' = v_txt)
                  or (v_fiche = 'zone' and j.section = 'zones' and j.details ->> 'code' = v_txt)
                  or (v_fiche = 'option' and j.section = 'options_catalogue' and j.details ->> 'code' = v_txt)
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Exposant : tout ce qui est noté pour la structure (fiche, note interne, produits, options, documents,
  -- messages, relances, échanges, emplacement, signatures, enregistrements de l'espace exposant).
  -- Toute la rubrique exposants seulement (est_admin, la règle du journal) : un accès ciblé n'y a pas droit.
  -- ---------------------------------------------------------------------
  else
    v_ok := v_secrete or public.est_admin();
    select e.id into v_id from public.exposants e where e.id = droits.uuid_ou_null(v_cle) or e.slug = v_bas limit 1;
    if v_id is null then
      select droits.uuid_ou_null(j.details ->> 'id') into v_id from public.journal j
       where j.section = 'exposants' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
    end if;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}'), coalesce(array_agg(x.objet order by x.le desc, x.id desc), '{}')
        into v_jids, v_objets
        from (select j.id, j.le,
                     case j.section
                       when 'produits' then coalesce(j.details ->> 'nom',
                              (select p.nom from public.produits p where p.id = droits.uuid_ou_null(j.details ->> 'id')))
                       when 'exposant_options' then coalesce(
                              (select o.libelle from public.options_catalogue o where o.code = j.details ->> 'option_code'),
                              j.details ->> 'option_code')
                       when 'documents' then coalesce(j.details ->> 'nom_original',
                              (select d.nom_original from public.documents d where d.id = droits.uuid_ou_null(j.details ->> 'id')))
                       when 'document_ajouter' then j.details ->> 'nom_original'
                       when 'emplacements' then j.details ->> 'num'
                       when 'relances' then coalesce(j.details ->> 'objet', j.details ->> 'motif')
                       when 'demandes' then left(j.details ->> 'texte', 120)
                       when 'acces_exposant' then j.details ->> 'email'
                       when 'signatures' then coalesce(
                              (select s.titre from public.documents_a_signer s where s.id = droits.uuid_ou_null(j.details ->> 'document_id')),
                              j.details ->> 'code')
                     end as objet
                from public.journal j
               where j.exposant_id = v_id
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;
  end if;

  if not v_ok then
    raise exception 'Accès refusé : vous ne pouvez pas voir l''historique de cette fiche.' using errcode = '42501';
  end if;
  if v_id is null and v_txt is null then
    raise exception 'Fiche introuvable.' using errcode = 'P0002';
  end if;

  v_montants := v_secrete or droits.peut('compta', 'lecture')
                or (v_fiche = 'artiste' and droits.peut('artistes_contrats', 'lecture'));

  -- Une ligne réduite (élément parti vers une autre fiche, ou sorti des catégories lisibles) : « modification »,
  -- son identifiant et le champ qui l'a fait partir, rien d'autre
  return query
    select j.id, j.le,
           case when v_complet or j.qui = v_moi then j.qui end,
           droits.journal_qui_nom(j.qui, v_complet or j.qui = v_moi),
           r.act, j.section,
           droits.journal_quoi(j.section, r.act, r.det, ch.champs),
           case when v_montants then c.objet else droits.journal_texte_sans_montant(c.objet) end,
           ch.champs,
           case when v_montants then r.det else droits.journal_sans_montants(r.det) end
      from unnest(coalesce(v_jids, '{}'), coalesce(v_objets, '{}'), coalesce(v_reduits, '{}'))
             with ordinality as c(jid, objet, reduit, n)
      join public.journal j on j.id = c.jid
      cross join lateral (
        select case when c.reduit is null then j.action else 'modification' end as act,
               case when c.reduit is not null
                      then jsonb_strip_nulls(jsonb_build_object('id', j.details -> 'id', 'champs', jsonb_build_array(c.reduit)))
                    when v_complet then j.details
                    else droits.journal_sans_auteurs(j.details) end as det) r
      cross join lateral (select droits.journal_champs(j.section, r.act, r.det) as champs) ch
     order by c.n;
end;
$$;

-- ===========================================================================
-- 6. Droits explicites (anon : rien). Les aides internes ne sont appelées que par journal_fiche et les déclencheurs.
-- ===========================================================================
revoke execute on function droits.journal_cle_montant(text), droits.journal_texte_sans_montant(text),
  droits.journal_sans_montants(jsonb), droits.journal_sans_auteurs(jsonb), droits.journal_ligne(),
  droits.journal_qui_nom(text, boolean), droits.journal_champs(text, text, jsonb), droits.journal_champ_libelle(text),
  droits.journal_quoi(text, text, jsonb, text[]), droits.journal_lignes_enfants(text, uuid)
  from public, anon, authenticated;
revoke execute on function public.journal_fiche(text, text, int) from public, anon;
grant execute on function public.journal_fiche(text, text, int) to authenticated;
grant execute on function droits.journal_cle_montant(text), droits.journal_texte_sans_montant(text),
  droits.journal_sans_montants(jsonb), droits.journal_sans_auteurs(jsonb), droits.journal_ligne(),
  droits.journal_qui_nom(text, boolean), droits.journal_champs(text, text, jsonb), droits.journal_champ_libelle(text),
  droits.journal_quoi(text, text, jsonb, text[]), droits.journal_lignes_enfants(text, uuid),
  public.journal_fiche(text, text, int) to service_role;

-- ======================================================================
-- 20261212070000_options_ainterexpo.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace Ainterexpo : l'onglet s'appelle « Options » (décision de Morgan du 11/12/2026).
-- On y veut le prix de tout ce que le site propose, du branchement électrique au chariot élévateur au quart d'heure.
--
--   Unité « heure » en plus (agents de sécurité, personnel), à côté de pièce, ml, m², forfait, jour, quart d'heure.
--   Catégories « manutention » (chariot élévateur, nacelle) et « personnel » (agents, SSIAP, nettoyage).
--   ainterexpo_articles.option_part : part d'un article du site dans l'option vendue à l'exposant
--     (le bloc électrique 4 kVA partagé en quatre donne l'option « 1 kW » : 0,25). Le coût exposant proposé
--     vaut cout_ht × option_part ; seul l'admin complet le règle (écriture directe réservée), jamais le site.
--   Messages : « options » au lieu de « boutique ».
-- Les noms internes (tables ainterexpo_articles…) ne changent pas.

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_unite_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_unite_check
  check (unite in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure'));

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_categorie_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_categorie_check
  check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere', 'mobilier', 'services', 'cuisson',
                       'manutention', 'personnel'));

alter table public.ainterexpo_articles
  add column if not exists option_part numeric(8, 4) not null default 1
  check (option_part > 0 and option_part <= 1000);
comment on column public.ainterexpo_articles.option_part is
  'Part de cet article dans l''option exposant liée (option_code) : coût exposant proposé = cout_ht × option_part. Ex. bloc 4 kVA partagé en quatre : 0,25. Réglé par l''admin complet.';

-- Corriger une option. Tous les champs sont envoyés (l'écran renvoie les valeurs affichées).
-- p_statut : « confirme » (prix vérifié) ou « pas_propose » ; une option ajoutée par le site garde son statut.
-- p_photo_path : null = inchangée, '' = retirer la photo.
create or replace function public.ainterexpo_article_maj(
  p_code text, p_cout_ht numeric, p_unite text, p_stock integer, p_dimensions text, p_commentaire text,
  p_statut text, p_photo_path text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
  v_statut text;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if p_statut not in ('confirme', 'pas_propose') then
    raise exception 'Statut refusé : « Je confirme », « Enregistrer » ou « On ne le propose pas ».';
  end if;
  if p_statut = 'confirme' and p_cout_ht is null then
    raise exception 'Indique le prix HT avant de le confirmer.';
  end if;
  if p_unite not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoie-la d''abord.';
  end if;
  v_statut := case when v_art.statut = 'propose_ainterexpo' and p_statut = 'confirme' then 'propose_ainterexpo' else p_statut end;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set cout_ht                = p_cout_ht,
         unite                  = p_unite,
         stock                  = p_stock,
         dimensions             = nullif(btrim(p_dimensions), ''),
         commentaire_ainterexpo = nullif(btrim(p_commentaire), ''),
         statut                 = v_statut,
         photo_path             = case when p_photo_path is null then photo_path else nullif(p_photo_path, '') end
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

-- Ajouter une option que la liste n'avait pas (statut « propose_ainterexpo »)
create or replace function public.ainterexpo_article_ajouter(
  p_categorie text, p_libelle text, p_cout_ht numeric, p_unite text, p_stock integer default null,
  p_dimensions text default null, p_commentaire text default null, p_description text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text := droits.ainterexpo_ecrire();
  v_base text;
  v_code text;
  v_n    integer := 1;
  v_art  public.ainterexpo_articles;
begin
  if (select count(*) from public.ainterexpo_articles) >= 400 then
    raise exception 'La liste compte déjà 400 options.';
  end if;
  if char_length(btrim(coalesce(p_libelle, ''))) = 0 then raise exception 'Indique le nom de l''option.'; end if;
  if coalesce(p_unite, 'piece') not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  v_base := 'ax_' || left(trim(both '_' from regexp_replace(lower(translate(btrim(p_libelle),
              'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa')), '[^a-z0-9]+', '_', 'g')), 40);
  if v_base = 'ax_' then v_base := 'ax_option'; end if;
  v_code := v_base;
  while exists (select 1 from public.ainterexpo_articles where code = v_code) loop
    v_n := v_n + 1; v_code := v_base || '_' || v_n;
  end loop;
  perform set_config('flore.qui', v_qui, true);
  insert into public.ainterexpo_articles (code, categorie, libelle, description, unite, cout_ht, stock, dimensions,
                                          commentaire_ainterexpo, statut, ordre)
  values (v_code, p_categorie, btrim(p_libelle), nullif(btrim(p_description), ''), coalesce(p_unite, 'piece'),
          p_cout_ht, p_stock, nullif(btrim(p_dimensions), ''), nullif(btrim(p_commentaire), ''), 'propose_ainterexpo', 1000)
  returning * into v_art;
  return v_art;
end;
$$;

revoke execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text) from public, anon;
grant execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text) to authenticated;
revoke execute on function public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text) from public, anon;
grant execute on function public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text) to authenticated;

-- ======================================================================
-- 20261212080000_raccord_pointage_benevoles.sql
-- ======================================================================
-- Raccord entre le pointage des bénévoles (onglet Équipes) et le journal des tablettes d'accueil (table pointages).
--
-- benevole_pointer marque l'accréditation de la personne arrivée (ou l'annule) sans rien écrire dans pointages :
-- les tablettes d'accueil, qui suivent pointages en direct, ne voyaient pas ce changement avant leur prochain
-- rechargement. Désormais chaque changement d'accréditation fait par l'onglet Équipes ajoute une ligne de pointage
-- (arrivée ou annulation, avec l'arrivée annulée quand on la connaît), comme un geste de tablette.
-- Rien d'autre ne change : mêmes droits, même retour, mêmes règles (une arrivée pointée à l'accueil n'est jamais
-- effacée par l'onglet Équipes).

create or replace function public.benevole_pointer(p_affectation uuid, p_arrive boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := droits.equipes_ecrire();
  v_a     public.affectations;
  v_avant timestamptz;
  v_acc   int := 0;
begin
  select * into v_a from public.affectations where id = p_affectation for update;
  if not found then raise exception 'Affectation introuvable.'; end if;
  v_avant := v_a.arrive_le;
  perform set_config('flore.qui', v_qui, true);
  if coalesce(p_arrive, true) then
    if v_a.arrive_le is null then
      update public.affectations set arrive_le = now(), arrive_par = v_qui where id = p_affectation returning * into v_a;
    end if;
    with m as (
      update public.accreditations
         set arrive_le = v_a.arrive_le
       where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le is null
       returning id, arrive_le
    )
    insert into public.pointages (id, accreditation_id, action, nombre, arrives_apres, places, le)
    select gen_random_uuid(), m.id, 'arrivee', 1, 1, 1, m.arrive_le from m;
    get diagnostics v_acc = row_count;
  elsif v_a.arrive_le is not null then
    update public.affectations set arrive_le = null, arrive_par = null where id = p_affectation returning * into v_a;
    with m as (
      update public.accreditations
         set arrive_le = null
       where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le = v_avant
         and not exists (select 1 from public.affectations x where x.personne_id = v_a.personne_id and x.arrive_le is not null)
       returning id
    )
    insert into public.pointages (id, accreditation_id, action, nombre, annule, arrives_apres, places, le)
    select gen_random_uuid(), m.id, 'annulation', 1,
           (select t.id from public.pointages t
             where t.accreditation_id = m.id and t.action = 'arrivee' and t.nombre > 0
             order by t.seq desc limit 1),
           0, 1, now()
      from m;
    get diagnostics v_acc = row_count;
    -- Une personne refusée ou retirée gardait son poste parce qu'elle était déjà pointée : pointage annulé, le poste est libéré
    if not droits.personne_active((select p.statut from public.personnes p where p.id = v_a.personne_id)) then
      delete from public.affectations where id = p_affectation;
    end if;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'arrive_le', v_a.arrive_le, 'arrive_par', v_a.arrive_par, 'accreditation_modifiee', v_acc > 0);
end;
$$;

-- Droits inchangés (create or replace les garde), rappelés ici pour qu'aucune relecture n'ait à le supposer
revoke execute on function public.benevole_pointer(uuid, boolean) from public, anon;
grant execute on function public.benevole_pointer(uuid, boolean) to authenticated, service_role;

-- ======================================================================
-- 20261213010000_ainterexpo_reglages.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace Ainterexpo : marge réglable, détails d'une option sans toucher au prix,
-- retrait d'une option ajoutée par le site, plan d'exploitation sans libellé de stand partenaire.
--
-- Pourquoi :
--   1. La marge sur les options vendues aux exposants n'est pas encore décidée (Morgan, 11/12/2026) : elle ne doit jamais
--      être écrite en dur dans l'écran. Elle est rangée ici (ainterexpo_reglages, une seule ligne), réglable par l'admin
--      complet seulement ; le compte du site (Ainterexpo) ne la lit jamais. Par défaut, la pratique actuelle : coût + 15 %,
--      arrondi à l'euro supérieur. Ce n'est qu'une proposition : options_catalogue ne change qu'au clic « Je valide ».
--   2. ainterexpo_article_maj ne connaît que « confirmé » ou « pas proposé » : ajouter une photo, le stock, les dimensions
--      ou un commentaire faisait passer le prix pour confirmé. ainterexpo_article_infos enregistre ces détails sans toucher
--      au prix, à l'unité ni au statut.
--   3. Tout ce qu'on crée doit pouvoir se supprimer : ainterexpo_article_retirer permet au site de retirer une option qu'il
--      a lui-même ajoutée (jamais une option de FLORE, jamais une option reliée à l'espace des exposants).
--   4. ainterexpo_plan renvoyait le libellé et l'enseigne des stands partenaires et des activations : ils peuvent porter
--      le nom d'un partenaire pas encore annoncé. Le compte du site n'en a pas besoin (numéro, type, dimensions, kW, eau).
-- Rien n'est envoyé à personne. Les noms internes (ainterexpo_articles…) ne changent pas.

-- ===========================================================================
-- 1. Réglages de l'espace Ainterexpo (admin complet seulement)
-- ===========================================================================
create table public.ainterexpo_reglages (
  id        boolean primary key default true check (id),
  marge_pct numeric(6, 2) not null default 15 check (marge_pct >= 0 and marge_pct <= 500),
  arrondi   text not null default 'euro_superieur' check (arrondi in ('euro_superieur', 'centime')),
  maj_le    timestamptz not null default now(),
  maj_par   text check (char_length(maj_par) <= 200)
);
comment on table public.ainterexpo_reglages is
  'Une seule ligne. Marge proposée sur le coût Ainterexpo pour le prix exposant d''une option (proposition seulement : options_catalogue ne change qu''au clic « Je valide » de l''admin complet). Jamais lue par le compte du site.';
insert into public.ainterexpo_reglages (id) values (true) on conflict (id) do nothing;

create or replace function droits.ainterexpo_reglages_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger ainterexpo_reglages_avant before update on public.ainterexpo_reglages
  for each row execute function droits.ainterexpo_reglages_avant();
-- Journal commun (public.journal, lu par l'équipe exposants, jamais par le site) : qui a changé la marge, quand
create trigger ainterexpo_reglages_journal after update on public.ainterexpo_reglages
  for each row execute function droits.journal_ligne();

alter table public.ainterexpo_reglages enable row level security;
create policy ainterexpo_reglages_lecture on public.ainterexpo_reglages for select to authenticated
  using ((select public.est_admin_complet()));
create policy ainterexpo_reglages_modif on public.ainterexpo_reglages for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
revoke all on public.ainterexpo_reglages from public, anon, authenticated;
grant select, update on public.ainterexpo_reglages to authenticated;
grant all on public.ainterexpo_reglages to service_role;
revoke execute on function droits.ainterexpo_reglages_avant() from public, anon, authenticated;

-- ===========================================================================
-- 2. Détails d'une option (stock, dimensions, commentaire, photo) sans toucher au prix ni au statut
-- ===========================================================================
-- p_photo_path : null = inchangée, '' = retirer la photo.
create or replace function public.ainterexpo_article_infos(
  p_code text, p_stock integer, p_dimensions text, p_commentaire text, p_photo_path text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if p_stock is not null and (p_stock < 0 or p_stock > 100000) then
    raise exception 'Stock : un nombre entre 0 et 100 000.';
  end if;
  if char_length(coalesce(p_dimensions, '')) > 200 then raise exception 'Dimensions : 200 caractères au plus.'; end if;
  if char_length(coalesce(p_commentaire, '')) > 2000 then raise exception 'Commentaire : 2 000 caractères au plus.'; end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoie-la d''abord.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set stock                  = p_stock,
         dimensions             = nullif(btrim(p_dimensions), ''),
         commentaire_ainterexpo = nullif(btrim(p_commentaire), ''),
         photo_path             = case when p_photo_path is null then photo_path else nullif(p_photo_path, '') end
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

-- ===========================================================================
-- 3. Retirer une option que le site a ajoutée (statut « propose_ainterexpo », non reliée à l'espace des exposants)
-- ===========================================================================
-- La photo éventuelle est retirée du stockage par l'écran avant l'appel (le site a le droit de suppression dans son bucket).
create or replace function public.ainterexpo_article_retirer(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if v_art.statut <> 'propose_ainterexpo' then
    raise exception 'Tu ne peux retirer qu''une option que tu as ajoutée. Pour les autres : « On ne le propose pas ».';
  end if;
  if v_art.option_code is not null then
    raise exception 'Cette option est déjà proposée aux exposants : demande à FLORE de la retirer.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  delete from public.ainterexpo_articles where code = p_code;
  return true;
end;
$$;

revoke execute on function public.ainterexpo_article_infos(text, integer, text, text, text),
  public.ainterexpo_article_retirer(text) from public, anon;
grant execute on function public.ainterexpo_article_infos(text, integer, text, text, text),
  public.ainterexpo_article_retirer(text) to authenticated;

-- ===========================================================================
-- 4. Plan d'exploitation : ni libellé ni enseigne pour les stands partenaires et les activations
-- ===========================================================================
create or replace function public.ainterexpo_plan()
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric, attribue boolean, enseigne text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.num, e.hall, e.type,
         case when e.type in ('partenaire', 'activation') then null else e.libelle end,
         e.largeur, e.profondeur, e.surface, e.phase, e.eau, e.kw,
         e.x, e.y, e.rotation, (e.statut = 'attribue'),
         case when e.statut = 'attribue' and e.type not in ('partenaire', 'activation') then x.nom_affiche end
    from public.emplacements e
    left join public.exposants x on x.id = e.exposant_id
   where e.statut <> 'retire'
     and public.peut('ainterexpo', 'lecture')
   order by e.hall, e.num
$$;
revoke execute on function public.ainterexpo_plan() from public, anon;
grant execute on function public.ainterexpo_plan() to authenticated;

-- ======================================================================
-- 20261213060000_mon_profil_preferences.sql
-- ======================================================================
-- Mon profil : chaque membre du QG règle son nom affiché, son téléphone du jour J et ses préférences d'affichage,
-- et demande un accès qui lui manque. Demande de Morgan du 11/12/2026 (« pouvoir personnaliser son profil »).
--
--   membres_preferences          une ligne par personne connectée au QG (membre actif ou admin complet) :
--                                téléphone du jour J et préférences (page d'ouverture, favoris, barre réduite,
--                                densité des tableaux, pastilles). Suivies d'un appareil à l'autre.
--                                Lecture : la personne elle-même, et l'admin complet (lui seul voit les téléphones
--                                des autres). Écriture : seulement par profil_maj, jamais en direct.
--   profil_maj(nom, telephone, preferences)
--                                la personne modifie SON nom affiché, SON téléphone et SES préférences.
--                                Jamais sa fonction, ses accès ni son statut (aucun paramètre ne le permet).
--                                Paramètre nul : inchangé. Préférences fusionnées ; une clé à null est retirée.
--   acces_demandes               les demandes d'accès (« Demander un accès » dans Mon profil). Aucun e-mail :
--                                la demande apparaît dans l'onglet Accès, Morgan l'accorde ou la refuse.
--   acces_demander(rubrique, niveau, motif)        membre actif seulement ; une demande en attente par rubrique.
--   acces_demande_traiter(id, accorder)            admin complet seulement ; accorder ajoute l'accès (ou passe
--                                                  la lecture en écriture), refuser le note. Tout est au journal.
--   mon_profil()                 rend aussi le téléphone et les préférences de la personne connectée.
--   droits.rubriques_qg()        la liste des rubriques, en un seul endroit pour les nouvelles fonctions ; un test
--                                vérifie qu'elle reste alignée sur la contrainte acces_rubrique_check.
--
-- Écartés par Morgan : photo de profil, mode sombre, thèmes. Rien pour anon. Aucune donnée réelle (dépôt public).

-- ===========================================================================
-- 1. Rubriques et identité QG
-- ===========================================================================
create or replace function droits.rubriques_qg()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
               'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo']
$$;

-- Personne connectée au QG : admin complet, ou membre actif. Un exposant connecté à son espace n'en fait pas partie.
create or replace function droits.membre_qg()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte() is not null
     and (public.est_admin_complet()
          or exists (select 1 from public.membres m where m.email = public.email_connecte() and m.actif))
$$;

-- ===========================================================================
-- 2. Préférences et téléphone
-- ===========================================================================
create table public.membres_preferences (
  email       text primary key
              check (email = lower(btrim(email)) and char_length(email) <= 200),
  telephone   text check (telephone is null or telephone ~ '^\+?[0-9 .()-]{6,25}$'),
  preferences jsonb not null default '{}'::jsonb
              check (jsonb_typeof(preferences) = 'object' and octet_length(preferences::text) <= 4000),
  maj_le      timestamptz not null default now()
);

comment on table public.membres_preferences is
  'Mon profil : téléphone du jour J et préférences d''affichage d''une personne du QG. Lecture : soi-même et l''admin complet. Écriture : profil_maj seulement.';

alter table public.membres_preferences enable row level security;
create policy membres_preferences_lecture on public.membres_preferences for select to authenticated
  using (email = (select public.email_connecte()) or (select public.est_admin_complet()));

revoke all on table public.membres_preferences from public, anon, authenticated;
grant select on public.membres_preferences to authenticated;
grant all on public.membres_preferences to service_role;

-- Contrôle des préférences : seules les clés connues, avec le bon type
create or replace function droits.preferences_valides(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  e jsonb;
begin
  if p is null then return null; end if;
  if jsonb_typeof(p) <> 'object' then return 'Préférences illisibles.'; end if;
  for k, v in select * from jsonb_each(p) loop
    if jsonb_typeof(v) = 'null' then continue; end if;  -- null : la clé est retirée
    case k
      when 'accueil' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^#/[a-z0-9/_-]{1,100}$' then
          return 'Page d''ouverture invalide.';
        end if;
      when 'favoris' then
        if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 12 then
          return 'Favoris : 12 au plus.';
        end if;
        for e in select * from jsonb_array_elements(v) loop
          if jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[a-z0-9/_-]{1,60}$' then
            return 'Favori invalide.';
          end if;
        end loop;
      when 'barre_reduite' then
        if jsonb_typeof(v) <> 'boolean' then return 'Barre réduite : oui ou non.'; end if;
      when 'densite' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('confort', 'compact') then
          return 'Densité : confort ou compact.';
        end if;
      when 'pastilles' then
        if jsonb_typeof(v) <> 'object' then return 'Pastilles illisibles.'; end if;
        for e in select value from jsonb_each(v) loop
          if jsonb_typeof(e) <> 'boolean' then return 'Pastilles : oui ou non par rubrique.'; end if;
        end loop;
        if exists (select 1 from jsonb_object_keys(v) c where not (c = any (droits.rubriques_qg()))) then
          return 'Pastille d''une rubrique inconnue.';
        end if;
      else
        return 'Préférence inconnue : ' || left(k, 40) || '.';
    end case;
  end loop;
  return null;
end;
$$;

create or replace function public.profil_maj(p_nom text default null, p_telephone text default null, p_preferences jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := public.email_connecte();
  v_nom   text := nullif(btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:]]', '', 'g')), '');
  v_tel   text := btrim(regexp_replace(coalesce(p_telephone, ''), '[[:cntrl:]]', '', 'g'));
  v_err   text;
  v_prefs jsonb;
begin
  if not droits.membre_qg() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_nom is not null then
    if v_nom is null then raise exception 'Indiquez votre nom.' using errcode = '22023'; end if;
    if char_length(v_nom) > 120 then raise exception 'Nom trop long (120 caractères au plus).' using errcode = '22023'; end if;
  end if;
  if p_telephone is not null and v_tel <> '' and v_tel !~ '^\+?[0-9 .()-]{6,25}$' then
    raise exception 'Numéro de téléphone invalide.' using errcode = '22023';
  end if;
  v_err := droits.preferences_valides(p_preferences);
  if v_err is not null then raise exception '%', v_err using errcode = '22023'; end if;

  perform set_config('flore.qui', v_email, true);
  -- Le nom affiché : celui des membres, sinon celui de l'admin complet (jamais la fonction, le rôle ni le statut)
  if p_nom is not null then
    update public.membres set nom = v_nom, maj_le = now() where email = v_email and nom is distinct from v_nom;
    if not found and not exists (select 1 from public.membres m where m.email = v_email) then
      update public.admins set nom = v_nom where email = v_email and role = 'admin';
    end if;
  end if;

  insert into public.membres_preferences as mp (email) values (v_email) on conflict (email) do nothing;
  select mp.preferences into v_prefs from public.membres_preferences mp where mp.email = v_email for update;
  v_prefs := jsonb_strip_nulls(v_prefs || coalesce(p_preferences, '{}'::jsonb));
  if octet_length(v_prefs::text) > 4000 then
    raise exception 'Trop de préférences.' using errcode = '22023';
  end if;
  update public.membres_preferences
     set telephone   = case when p_telephone is null then telephone else nullif(v_tel, '') end,
         preferences = v_prefs,
         maj_le      = now()
   where email = v_email;
  return public.mon_profil();
end;
$$;

-- ===========================================================================
-- 3. Demandes d'accès
-- ===========================================================================
create table public.acces_demandes (
  id         uuid primary key default gen_random_uuid(),
  email      text not null references public.membres (email) on update cascade on delete cascade,
  rubrique   text not null check (rubrique ~ '^[a-z_]{2,40}$'),
  niveau     text not null check (niveau in ('lecture', 'ecriture')),
  motif      text check (motif is null or char_length(motif) <= 500),
  statut     text not null default 'en_attente' check (statut in ('en_attente', 'accorde', 'refuse')),
  cree_le    timestamptz not null default now(),
  traite_le  timestamptz,
  traite_par text
);
create unique index acces_demandes_une_en_attente on public.acces_demandes (email, rubrique) where statut = 'en_attente';

comment on table public.acces_demandes is
  'Demandes d''accès faites depuis Mon profil. Aucun e-mail. Lecture : la personne et l''admin complet. Écriture : acces_demander et acces_demande_traiter seulement.';

alter table public.acces_demandes enable row level security;
create policy acces_demandes_lecture on public.acces_demandes for select to authenticated
  using (email = (select public.email_connecte()) or (select public.est_admin_complet()));

revoke all on table public.acces_demandes from public, anon, authenticated;
grant select on public.acces_demandes to authenticated;
grant all on public.acces_demandes to service_role;

create trigger acces_demandes_journal after insert or update or delete on public.acces_demandes
  for each row execute function droits.journaliser();

create or replace function public.acces_demander(p_rubrique text, p_niveau text default 'lecture', p_motif text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := public.email_connecte();
  v_motif text := nullif(btrim(regexp_replace(coalesce(p_motif, ''), '[[:cntrl:]]', ' ', 'g')), '');
  v_d     public.acces_demandes;
begin
  if v_email is null or not exists (select 1 from public.membres m where m.email = v_email and m.actif)
     or public.est_admin_complet() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_rubrique is null or not (p_rubrique = any (droits.rubriques_qg())) then
    raise exception 'Rubrique inconnue.' using errcode = '22023';
  end if;
  if coalesce(p_niveau, '') not in ('lecture', 'ecriture') then
    raise exception 'Niveau : lecture ou écriture.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_motif, '')) > 500 then
    raise exception 'Motif trop long (500 caractères au plus).' using errcode = '22023';
  end if;
  if exists (select 1 from public.acces_demandes d where d.email = v_email and d.rubrique = p_rubrique and d.statut = 'en_attente') then
    raise exception 'Une demande pour cette rubrique est déjà en attente.' using errcode = '23505';
  end if;
  if (select count(*) from public.acces_demandes d where d.email = v_email and d.statut = 'en_attente') >= 5 then
    raise exception 'Cinq demandes sont déjà en attente.' using errcode = '23514';
  end if;
  perform set_config('flore.qui', v_email, true);
  insert into public.acces_demandes (email, rubrique, niveau, motif)
  values (v_email, p_rubrique, p_niveau, v_motif)
  returning * into v_d;
  return to_jsonb(v_d);
end;
$$;

create or replace function public.acces_demande_traiter(p_id uuid, p_accorder boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := public.email_connecte();
  v_d   public.acces_demandes;
begin
  if not public.est_admin_complet() then
    raise exception 'Seul l''admin complet traite les demandes d''accès.' using errcode = '42501';
  end if;
  if p_accorder is null then
    raise exception 'Indiquez si l''accès est accordé (oui) ou refusé (non).' using errcode = '22023';
  end if;
  select * into v_d from public.acces_demandes where id = p_id for update;
  if not found then raise exception 'Demande introuvable.' using errcode = 'P0002'; end if;
  if v_d.statut <> 'en_attente' then raise exception 'Cette demande est déjà traitée.' using errcode = '23514'; end if;

  perform set_config('flore.qui', v_qui, true);
  if p_accorder then
    insert into public.acces as a (email, rubrique, cible, niveau)
    values (v_d.email, v_d.rubrique, null, v_d.niveau)
    on conflict on constraint acces_unique
    do update set niveau = case when excluded.niveau = 'ecriture' then 'ecriture' else a.niveau end;
  end if;
  update public.acces_demandes
     set statut = case when p_accorder then 'accorde' else 'refuse' end, traite_le = now(), traite_par = v_qui
   where id = p_id
  returning * into v_d;
  return to_jsonb(v_d);
end;
$$;

-- ===========================================================================
-- 4. mon_profil rend aussi le téléphone et les préférences (de la personne connectée seulement)
-- ===========================================================================
create or replace function public.mon_profil()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.email_connecte() is null then null else
           jsonb_build_object(
             'email',       public.email_connecte(),
             'nom',         coalesce((select m.nom from public.membres m where m.email = public.email_connecte()),
                                     (select a.nom from public.admins a where a.email = public.email_connecte() and a.role = 'admin')),
             'fonction',    (select m.fonction from public.membres m where m.email = public.email_connecte()),
             'admin',       public.est_admin_complet(),
             'telephone',   (select p.telephone from public.membres_preferences p where p.email = public.email_connecte()),
             'preferences', coalesce((select p.preferences from public.membres_preferences p where p.email = public.email_connecte()), '{}'::jsonb))
         end
$$;

comment on function public.mon_profil() is
  'Profil de la personne connectée : {email, nom, fonction, admin, telephone, preferences}. Rien sur les autres personnes. Nul sans compte connecté.';

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel des demandes pour l'onglet Accès
-- ===========================================================================
revoke execute on function droits.rubriques_qg(), droits.membre_qg(), droits.preferences_valides(jsonb),
  public.profil_maj(text, text, jsonb), public.acces_demander(text, text, text), public.acces_demande_traiter(uuid, boolean),
  public.mon_profil()
  from public, anon;
grant execute on function droits.rubriques_qg(), droits.preferences_valides(jsonb) to authenticated;
grant execute on function public.profil_maj(text, text, jsonb), public.acces_demander(text, text, text),
  public.acces_demande_traiter(uuid, boolean), public.mon_profil() to authenticated, service_role;
revoke execute on function droits.membre_qg() from authenticated;

alter publication supabase_realtime add table public.acces_demandes;

-- ======================================================================
-- 20261213070000_raccourcis.sql
-- ======================================================================
-- Raccourcis du QG : des liens vers les outils extérieurs (messagerie, comptabilité, signature, statistiques, stockage),
-- affichés en haut de l'onglet concerné. Demande de Morgan du 11/12/2026.
-- Rangés en base et non dans le dépôt : le dépôt du QG est public et ces adresses portent les identifiants des comptes.
-- Lecture : l'admin complet voit tout ; un membre ne voit que les raccourcis non réservés de ses rubriques
-- (ex. la visite 360° du site pour Ainterexpo). Écriture : admin complet seulement. Rien pour anon.

create table public.raccourcis (
  id         uuid primary key default gen_random_uuid(),
  onglet     text not null check (onglet ~ '^[a-z_-]{2,40}$'),          -- identifiant de l'onglet du QG (tableau, compta, options…)
  rubrique   text not null check (rubrique = any (droits.rubriques_qg())), -- rubrique qui règle la lecture
  libelle    text not null check (char_length(btrim(libelle)) between 1 and 60),
  url        text not null check (char_length(url) <= 600 and url ~ '^https://[^[:space:]<>"]{4,}$'),
  admin_seul boolean not null default true,
  ordre      integer not null default 0,
  cree_le    timestamptz not null default now()
);
create index raccourcis_onglet on public.raccourcis (onglet, ordre);

alter table public.raccourcis enable row level security;
create policy raccourcis_lecture on public.raccourcis for select to authenticated
  using ((select public.est_admin_complet()) or (not admin_seul and (select public.peut(rubrique, 'lecture'))));
create policy raccourcis_ajout on public.raccourcis for insert to authenticated with check ((select public.est_admin_complet()));
create policy raccourcis_modif on public.raccourcis for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy raccourcis_suppr on public.raccourcis for delete to authenticated using ((select public.est_admin_complet()));

revoke all on table public.raccourcis from public, anon, authenticated;
grant select, insert, update, delete on public.raccourcis to authenticated;
grant all on public.raccourcis to service_role;

create trigger raccourcis_journal after insert or update or delete on public.raccourcis
  for each row execute function droits.journaliser();

-- ======================================================================
-- 20261213080000_raccourcis_cible.sql
-- ======================================================================
-- Raccourcis : un raccourci peut viser une fiche précise d'un onglet (ex. la fiche du partenaire « afdiag »).
-- cible vide : tout l'onglet. Demande de Morgan du 11/12/2026 (lien de travail rangé dans le dossier d'un partenaire).
alter table public.raccourcis add column if not exists cible text
  check (cible is null or cible ~ '^[a-z0-9][a-z0-9-]{0,59}$');

-- ======================================================================
-- 20261213090000_ainterexpo_rayons_devis.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace Ainterexpo : deux rayons de plus dans l'onglet « Options », pour y ranger tout le devis du site
-- et pas seulement le matériel de stand (demande de Morgan du 11/12/2026).
--   « espaces » : halls, jour de montage, wifi organisateurs.
--   « scene »   : scène, praticables, gradin, proscénium, blocs électriques de la scène et de la régie.
-- Ces rayons ne correspondent à aucune option exposant : l'écran les marque « Réservée à FLORE ».
-- Les articles et leurs prix sont écrits en base, jamais dans ce dépôt.

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_categorie_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_categorie_check
  check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere', 'mobilier', 'services', 'cuisson',
                       'manutention', 'personnel', 'espaces', 'scene'));

-- ======================================================================
-- 20261213100000_qg_presse.sql
-- ======================================================================
-- FLORE 2027 · QG · Onglet « Relations presse » (demande de Morgan du 11/12/2026 : « un travail colossal à ce sujet »).
--
--   presse_medias       un média et son contact (rédaction, émission, journaliste), où on en est, la prochaine action
--   presse_echanges     l'historique : courrier, e-mail, appel, communiqué, rencontre, relance
--   presse_communiques  les communiqués de presse (brouillon, prêt, envoyé)
--   presse_retombees    ce qui est paru (article, reportage, interview, podcast, post), avec le lien et l'audience
--
-- Nouvelle rubrique d'accès « presse » : personne n'y a accès tant que Morgan ne l'a pas donné dans l'onglet Accès.
-- Les coordonnées des journalistes sont des données personnelles : lecture réservée à la rubrique, rien pour anon.
-- Les tables sont créées vides : elles se remplissent dans la base, jamais dans ce dépôt public.

-- ===========================================================================
-- 1. La rubrique « presse »
-- ===========================================================================
create or replace function droits.rubriques_qg()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
               'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo', 'presse']
$$;

alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse'));

-- ===========================================================================
-- 2. Les tables
-- ===========================================================================
create table if not exists public.presse_medias (
  id               uuid primary key default gen_random_uuid(),
  nom              text not null check (char_length(btrim(nom)) between 1 and 120),
  groupe           text check (char_length(groupe) <= 120),
  emission         text check (char_length(emission) <= 160),
  type             text not null default 'presse_ecrite'
                   check (type in ('tele', 'radio', 'presse_ecrite', 'magazine', 'web', 'agence', 'createur')),
  portee           text not null default 'national'
                   check (portee in ('local', 'regional', 'national', 'specialise', 'international')),
  contact_nom      text check (char_length(contact_nom) <= 120),
  contact_role     text check (char_length(contact_role) <= 120),
  email            text check (email is null or (char_length(email) <= 200 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  telephone        text check (char_length(telephone) <= 40),
  adresse          text check (char_length(adresse) <= 300),
  statut           text not null default 'a_contacter'
                   check (statut in ('a_contacter', 'contacte', 'relance', 'en_discussion', 'interesse', 'publie', 'sans_suite')),
  priorite         smallint not null default 2 check (priorite between 1 and 3),
  prochaine_action text check (char_length(prochaine_action) <= 300),
  prochaine_le     date,
  reference        text check (char_length(reference) <= 60),
  note             text check (char_length(note) <= 4000),
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now(),
  maj_par          text
);
create index if not exists presse_medias_statut on public.presse_medias (statut, priorite);

create table if not exists public.presse_echanges (
  id        uuid primary key default gen_random_uuid(),
  media_id  uuid not null references public.presse_medias (id) on delete cascade,
  le        date not null default current_date,
  canal     text not null default 'email'
            check (canal in ('courrier', 'email', 'telephone', 'communique', 'rencontre', 'reseaux', 'autre')),
  resume    text not null check (char_length(btrim(resume)) between 1 and 2000),
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now(),
  maj_par   text
);
create index if not exists presse_echanges_media on public.presse_echanges (media_id, le desc);

create table if not exists public.presse_communiques (
  id         uuid primary key default gen_random_uuid(),
  titre      text not null check (char_length(btrim(titre)) between 1 and 200),
  statut     text not null default 'brouillon' check (statut in ('brouillon', 'pret', 'envoye')),
  envoye_le  date,
  cible      text check (char_length(cible) <= 300),
  lien       text check (lien is null or (char_length(lien) <= 600 and lien ~ '^https://[^[:space:]<>"]{4,}$')),
  note       text check (char_length(note) <= 4000),
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now(),
  maj_par    text
);

create table if not exists public.presse_retombees (
  id         uuid primary key default gen_random_uuid(),
  media_id   uuid references public.presse_medias (id) on delete set null,
  media_nom  text check (char_length(media_nom) <= 120),
  titre      text not null check (char_length(btrim(titre)) between 1 and 300),
  le         date,
  type       text not null default 'article'
             check (type in ('article', 'reportage', 'interview', 'podcast', 'post', 'autre')),
  lien       text check (lien is null or (char_length(lien) <= 600 and lien ~ '^https://[^[:space:]<>"]{4,}$')),
  audience   integer check (audience is null or audience between 0 and 1000000000),
  note       text check (char_length(note) <= 2000),
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now(),
  maj_par    text
);

-- ===========================================================================
-- 3. Qui peut quoi : rubrique « presse » ; suppression par l'écriture presse (corbeille de l'écran)
-- ===========================================================================
do $$
declare t text;
begin
  foreach t in array array['presse_medias', 'presse_echanges', 'presse_communiques', 'presse_retombees'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.peut(''presse'', ''lecture'')))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.peut(''presse'', ''ecriture'')))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.peut(''presse'', ''ecriture''))) with check ((select public.peut(''presse'', ''ecriture'')))', t || '_modif', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.peut(''presse'', ''ecriture'')))', t || '_suppr', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;

-- ======================================================================
-- 20261213110000_personnes_profils.sql
-- ======================================================================
-- FLORE 2027 · QG · Profil des membres du comité de contrôle (demande de Morgan du 11/12/2026).
-- Le comité FLORE (contrôle sans gluten et sans lactose des exposants, pas l'association) a répondu à un questionnaire
-- « Présentation, disponibilités & cadre de participation ». Chaque réponse devient le profil de la fiche bénévole
-- (table personnes, type « comite ») : même personne, mêmes coordonnées, plus de double saisie.
--
--   personnes_profils  une ligne par personne : les champs utiles au tri (âge, métier, présence les 16 et 17/04,
--                      lien d'intérêts, droit à l'image, photo) et toutes les réponses dans « donnees »
--                      (liste de { s: rubrique, q: question, r: réponse }), jamais recopiées dans le journal.
--   stockage « personnes » (privé) : profils/<personne_id>/<fichier>, la photo autorisée.
--
-- Données personnelles : mêmes droits que les coordonnées des bénévoles (écriture de la rubrique équipes,
-- pour lire comme pour écrire). Rien pour anon. Aucune donnée dans ce dépôt public.

create table if not exists public.personnes_profils (
  personne_id       uuid primary key references public.personnes (id) on delete cascade,
  repondu_le        timestamptz,
  age               smallint check (age is null or age between 0 and 120),
  situation         text check (char_length(situation) <= 200),
  metier            text check (char_length(metier) <= 300),
  structure         text check (char_length(structure) <= 300),
  fonction_affichee text check (char_length(fonction_affichee) <= 300),
  instagram         text check (char_length(instagram) <= 200),
  linkedin          text check (char_length(linkedin) <= 400),
  present_16        text check (char_length(present_16) <= 120),
  present_17        text check (char_length(present_17) <= 120),
  lien_interets     boolean,
  image_nom         boolean,
  image_photo       boolean,
  image_metier      boolean,
  image_instagram   boolean,
  photo_path        text check (photo_path is null or (char_length(photo_path) <= 300 and photo_path ~ '^profils/[0-9a-f-]{36}/[A-Za-z0-9._-]+$')),
  donnees           jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(donnees) = 'array' and octet_length(donnees::text) <= 200000),
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now(),
  maj_par           text
);

alter table public.personnes_profils enable row level security;
create policy personnes_profils_lecture on public.personnes_profils for select to authenticated
  using ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_ajout on public.personnes_profils for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_modif on public.personnes_profils for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_suppr on public.personnes_profils for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));
revoke all on table public.personnes_profils from public, anon, authenticated;
grant select, insert, update, delete on public.personnes_profils to authenticated;
grant all on public.personnes_profils to service_role;

create trigger personnes_profils_avant before insert or update on public.personnes_profils
  for each row execute function droits.socle_avant();
create trigger personnes_profils_journal after insert or update or delete on public.personnes_profils
  for each row execute function droits.socle_journal();

-- Photos autorisées : stockage privé, images seulement
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personnes', 'personnes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_personnes_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_modif" on storage.objects for update to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')))
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_suppr" on storage.objects for delete to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')));

-- ======================================================================
-- 20261213120000_postes_lieu.sql
-- ======================================================================
-- FLORE 2027 · QG · Opérations jour J : lieu précis d'un poste, espaces de la scène et des coulisses
-- Onglet « Opérations jour J » (rubrique equipes) : chaque poste dit où se trouve la personne (espace + lieu précis),
-- qui y est placé et qui est arrivé. Le placement et le pointage restent faits par equipes_affecter, equipes_retirer et
-- benevole_pointer (aucun droit d'écriture directe sur affectations). Aucune donnée ici.

alter table public.postes
  add column lieu text check (lieu is null or char_length(btrim(lieu)) between 1 and 160);

comment on column public.postes.lieu is
  'Lieu précis du poste dans son espace (ex. « entrée nord, table 2 ») : affiché dans les Opérations jour J.';

alter table public.postes drop constraint postes_espace_check;
alter table public.postes add constraint postes_espace_check
  check (espace in ('hall_a', 'hall_b', 'accueil', 'auditorium', 'scene', 'backstage', 'parvis', 'parking', 'exterieur'));

-- ======================================================================
-- 20261213130000_presse_strategie.sql
-- ======================================================================
-- FLORE 2027 · QG · Relations presse : la stratégie de contact (onglet Relations presse, rubrique « presse »)
-- Pour qu'une personne extérieure (attachée de presse, bénévole RP) mène les relations presse depuis le QG avec la seule
-- rubrique « presse » : chaque média reçoit sa zone (ville, département ou pays), sa région, sa vague de contact, l'angle
-- proposé et la personne qui le suit ; les vagues de contact (plan daté : cibles, message) ont leur table.
-- Mêmes droits que les autres tables presse : lecture et écriture par la rubrique, journal. Aucune donnée ici.

create table if not exists public.presse_vagues (
  id        uuid primary key default gen_random_uuid(),
  numero    smallint not null unique check (numero between 1 and 20),
  titre     text not null check (char_length(btrim(titre)) between 1 and 160),
  debut     date,
  fin       date,
  cibles    text check (char_length(cibles) <= 300),
  message   text check (char_length(message) <= 2000),
  statut    text not null default 'prevue' check (statut in ('prevue', 'en_cours', 'terminee')),
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now(),
  maj_par   text,
  check (fin is null or debut is null or fin >= debut)
);
comment on table public.presse_vagues is 'Relations presse : plan de contact par vagues datées (cibles, message clé). Rubrique presse.';

alter table public.presse_medias
  add column if not exists zone      text check (zone is null or char_length(btrim(zone)) between 1 and 80),
  add column if not exists region    text check (region is null or char_length(btrim(region)) between 1 and 80),
  add column if not exists vague     smallint references public.presse_vagues (numero) on update cascade on delete set null,
  add column if not exists angle     text check (char_length(angle) <= 500),
  add column if not exists suivi_par text check (char_length(suivi_par) <= 120);
create index if not exists presse_medias_portee on public.presse_medias (portee, region, zone);
create index if not exists presse_medias_vague on public.presse_medias (vague);

alter table public.presse_vagues enable row level security;
create policy presse_vagues_lecture on public.presse_vagues for select to authenticated using ((select public.peut('presse', 'lecture')));
create policy presse_vagues_ajout on public.presse_vagues for insert to authenticated with check ((select public.peut('presse', 'ecriture')));
create policy presse_vagues_modif on public.presse_vagues for update to authenticated
  using ((select public.peut('presse', 'ecriture'))) with check ((select public.peut('presse', 'ecriture')));
create policy presse_vagues_suppr on public.presse_vagues for delete to authenticated using ((select public.peut('presse', 'ecriture')));
revoke all on table public.presse_vagues from public, anon, authenticated;
grant select, insert, update, delete on public.presse_vagues to authenticated;
grant all on public.presse_vagues to service_role;
create trigger presse_vagues_avant before insert or update on public.presse_vagues for each row execute function droits.socle_avant();
create trigger presse_vagues_journal after insert or update or delete on public.presse_vagues for each row execute function droits.socle_journal();

-- ======================================================================
-- 20261213140000_ainterexpo_quantites.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace Ainterexpo : deux quantités qui se parlent (demande de Morgan du 11/12/2026, 18h).
--
--   1. La quantité disponible (ainterexpo_articles.stock) est celle d'Ainterexpo : seul le site la remplit.
--      Morgan (admin complet) ne peut plus la changer, même en écrivant directement dans la table.
--   2. Réserve FLORE (reserve_flore) : ce que le festival garde pour lui (bars, régie, accueil…). Réglée par l'admin complet.
--   3. Ce qui reste pour les exposants : stock du site − réserve FLORE − quantités demandées dans les dossiers.
--      Une option exposant peut s'appuyer sur plusieurs articles du site (paravents de 2, 2,5, 3 et 4 m) et sur une part
--      d'article (bloc 4 kVA partagé en quatre : 0,25). Capacité de l'option = somme des floor((stock − réserve) / part).
--      Tant qu'une quantité du site manque, la capacité est inconnue : rien n'est bloqué.
--   4. Côté exposant : une demande qui dépasse ce qui reste est refusée par la base (message clair, avec le reste).
--      L'équipe FLORE (admin) peut dépasser en connaissance de cause : le reste s'affiche alors en négatif.
--   Les dossiers refusés ou désistés et les fiches de test ne comptent pas.
-- Rien n'est envoyé à personne.

-- ===========================================================================
-- 1. Réserve FLORE
-- ===========================================================================
alter table public.ainterexpo_articles
  add column if not exists reserve_flore integer not null default 0
  check (reserve_flore >= 0 and reserve_flore <= 100000);
comment on column public.ainterexpo_articles.reserve_flore is
  'Quantité gardée par FLORE pour son propre usage, déduite de ce qui reste pour les exposants. Réglée par l''admin complet.';

-- ===========================================================================
-- 2. La quantité du site n'appartient qu'au site
-- ===========================================================================
create or replace function droits.ainterexpo_stock_garde()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stock is distinct from old.stock and public.est_admin_complet() then
    raise exception 'La quantité disponible est celle d''Ainterexpo : seul le site peut la modifier.' using errcode = '42501';
  end if;
  if new.reserve_flore is distinct from old.reserve_flore
     and coalesce(public.email_connecte(), '') <> '' and not public.est_admin_complet() then
    raise exception 'La réserve FLORE se règle par l''équipe FLORE.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists ainterexpo_stock_garde on public.ainterexpo_articles;
create trigger ainterexpo_stock_garde before update on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_stock_garde();
revoke execute on function droits.ainterexpo_stock_garde() from public, anon, authenticated;

-- Régler la réserve FLORE d'un article (admin complet seulement)
create or replace function public.ainterexpo_reserve_maj(p_code text, p_reserve integer)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_art public.ainterexpo_articles;
begin
  if not public.est_admin_complet() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_reserve is null or p_reserve < 0 or p_reserve > 100000 then
    raise exception 'Réserve FLORE : un nombre entre 0 et 100 000.';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'claude'), true);
  update public.ainterexpo_articles set reserve_flore = p_reserve where code = p_code returning * into v_art;
  if not found then raise exception 'Option introuvable.'; end if;
  return v_art;
end;
$$;
revoke execute on function public.ainterexpo_reserve_maj(text, integer) from public, anon;
grant execute on function public.ainterexpo_reserve_maj(text, integer) to authenticated;

-- ===========================================================================
-- 3. Calculs (fonctions internes, lues par les fonctions publiques ci-dessous)
-- ===========================================================================
-- Quantité demandée d'une option par les exposants qui comptent (un exposant peut être exclu : celui qu'on enregistre)
create or replace function droits.option_demande(p_option text, p_sauf uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(o.quantite), 0)::integer
    from public.exposant_options o
    join public.exposants e on e.id = o.exposant_id
   where o.option_code = p_option
     and (p_sauf is null or o.exposant_id <> p_sauf)
     and e.etape not in ('refuse', 'desiste')
     and coalesce(e.fiche_test, false) = false;
$$;

-- Capacité d'une option pour les exposants : null tant qu'un article relié n'a pas de quantité du site
create or replace function droits.option_capacite(p_option text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 or bool_or(a.stock is null) then null
              else sum(floor(greatest(a.stock - a.reserve_flore, 0) / a.option_part))::integer end
    from public.ainterexpo_articles a
   where a.option_code = p_option and a.statut <> 'pas_propose';
$$;
revoke execute on function droits.option_demande(text, uuid), droits.option_capacite(text) from public, anon, authenticated;

-- ===========================================================================
-- 4. Lecture : par article (QG, onglet Options) et par option (espace exposant)
-- ===========================================================================
-- Le site voit les totaux (jamais un nom d'exposant ni un prix exposant). L'équipe FLORE aussi.
create or replace function public.ainterexpo_quantites()
returns table (code text, stock integer, reserve_flore integer, option_code text, option_part numeric,
               articles_lies integer, demande integer, capacite integer, reste integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.peut('ainterexpo', 'lecture') or public.est_admin()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return query
    select a.code, a.stock, a.reserve_flore, a.option_code, a.option_part,
           (select count(*)::integer from public.ainterexpo_articles b where b.option_code = a.option_code and b.statut <> 'pas_propose'),
           case when a.option_code is null then 0 else droits.option_demande(a.option_code) end,
           case when a.option_code is null then (case when a.stock is null then null else greatest(a.stock - a.reserve_flore, 0) end)
                else droits.option_capacite(a.option_code) end,
           case when a.option_code is null then (case when a.stock is null then null else a.stock - a.reserve_flore end)
                else droits.option_capacite(a.option_code) - droits.option_demande(a.option_code) end
      from public.ainterexpo_articles a;
end;
$$;
revoke execute on function public.ainterexpo_quantites() from public, anon;
grant execute on function public.ainterexpo_quantites() to authenticated;

-- Pour l'exposant connecté : combien il peut encore prendre de chaque option (null = pas de limite connue).
-- Ses propres quantités sont rendues disponibles (il peut garder ou réduire ce qu'il a déjà).
create or replace function public.options_restantes()
returns table (option_code text, reste integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_moi uuid := public.mon_exposant_id();
begin
  if v_moi is null and not public.est_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return query
    select c.code,
           case when droits.option_capacite(c.code) is null then null
                else greatest(droits.option_capacite(c.code) - droits.option_demande(c.code, v_moi), 0) end
      from public.options_catalogue c
     where c.actif;
end;
$$;
revoke execute on function public.options_restantes() from public, anon;
grant execute on function public.options_restantes() to authenticated;

-- ===========================================================================
-- 5. Garde-fou : une demande d'exposant ne dépasse jamais ce qui reste
-- ===========================================================================
create or replace function droits.exposant_option_dispo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap   integer;
  v_autre integer;
  v_lib   text;
begin
  -- L'équipe FLORE peut dépasser en connaissance de cause (le reste s'affiche en négatif dans le QG)
  if public.est_admin() or coalesce(public.email_connecte(), '') = '' then return new; end if;
  if tg_op = 'UPDATE' and new.quantite <= old.quantite and new.option_code = old.option_code then return new; end if;
  -- Une demande à la fois par option : deux exposants ne prennent pas la dernière table en même temps
  select libelle into v_lib from public.options_catalogue where code = new.option_code for update;
  v_cap := droits.option_capacite(new.option_code);
  if v_cap is null then return new; end if;
  v_autre := droits.option_demande(new.option_code, new.exposant_id);
  if v_autre + new.quantite > v_cap then
    raise exception '%', case when v_cap - v_autre <= 0
      then format('« %s » n''est plus disponible. Écrivez-nous si vous en avez besoin.', v_lib)
      else format('« %s » : il n''en reste que %s.', v_lib, v_cap - v_autre) end
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists exposant_option_dispo on public.exposant_options;
create trigger exposant_option_dispo before insert or update on public.exposant_options
  for each row execute function droits.exposant_option_dispo();
revoke execute on function droits.exposant_option_dispo() from public, anon, authenticated;

-- ======================================================================
-- 20261213150000_produits_fabrication.sql
-- ======================================================================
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

-- ======================================================================
-- 20261213160000_renforts_logistique.sql
-- ======================================================================
-- Espace exposant · Ma logistique : une personne ou un véhicule de plus se demande, avec une raison,
-- et l'équipe FLORE (comité compris, selon ses accès Exposants) l'accorde ou le refuse (demande de Morgan du 11/12/2026).
--   exposants.equipe_max    : personnes autorisées (2 par défaut, 8 au plus)
--   exposants.vehicules_max : véhicules autorisés (1 par défaut, 4 au plus)
--   public.renforts         : les demandes (objet equipe ou vehicule, nombre, motif, statut, réponse)
-- L'exposant demande par public.renfort_demander ; FLORE répond par public.renfort_traiter, qui relève le plafond.
-- prive.dossier_enregistrer contrôle désormais les listes avec ces plafonds au lieu de 4 et 2.

alter table public.exposants
  add column if not exists equipe_max smallint not null default 2 check (equipe_max between 1 and 8),
  add column if not exists vehicules_max smallint not null default 1 check (vehicules_max between 0 and 4);

-- Personne ne perd ce qu'il a déjà saisi
update public.exposants set
  equipe_max = greatest(2, least(8, jsonb_array_length(equipe))),
  vehicules_max = greatest(1, least(4, jsonb_array_length(vehicules)));

create table if not exists public.renforts (
  id          uuid primary key default gen_random_uuid(),
  exposant_id uuid not null references public.exposants (id) on delete cascade,
  objet       text not null check (objet in ('equipe', 'vehicule')),
  nombre      smallint not null default 1 check (nombre between 1 and 4),
  motif       text not null check (char_length(btrim(motif)) between 5 and 500),
  statut      text not null default 'en_attente' check (statut in ('en_attente', 'accorde', 'refuse')),
  reponse     text check (reponse is null or char_length(reponse) <= 500),
  traite_par  text,
  traite_le   timestamptz,
  cree_le     timestamptz not null default now()
);
create index if not exists renforts_exposant_idx on public.renforts (exposant_id);
create unique index if not exists renforts_une_attente on public.renforts (exposant_id, objet) where statut = 'en_attente';

alter table public.renforts enable row level security;
revoke all on public.renforts from anon, authenticated;
grant select on public.renforts to authenticated;
drop policy if exists renforts_lecture on public.renforts;
create policy renforts_lecture on public.renforts for select to authenticated
  using (exposant_id = public.mon_exposant_id() or public.est_admin() or droits.peut('exposants', 'lecture', exposant_id::text));

-- L'exposant demande (une demande en attente par objet)
create or replace function public.renfort_demander(p_objet text, p_nombre int, p_motif text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  v_motif text := public.texte_propre(p_motif, 500);
  v_neuf uuid;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  if p_objet not in ('equipe', 'vehicule') then
    raise exception 'Demande invalide.';
  end if;
  if p_nombre is null or p_nombre < 1 or p_nombre > 4 then
    raise exception 'Vous pouvez demander de 1 à 4 de plus.';
  end if;
  if v_motif is null or char_length(v_motif) < 5 then
    raise exception 'Expliquez en quelques mots pourquoi vous en avez besoin.';
  end if;
  if exists (select 1 from public.renforts where exposant_id = v_id and objet = p_objet and statut = 'en_attente') then
    raise exception 'Une demande est déjà en attente : FLORE vous répond ici.';
  end if;
  insert into public.renforts (exposant_id, objet, nombre, motif) values (v_id, p_objet, p_nombre, v_motif)
  returning id into v_neuf;
  return v_neuf;
end;
$$;

-- FLORE accorde ou refuse ; accorder relève le plafond de l'exposant
create or replace function public.renfort_traiter(p_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.renforts;
begin
  select * into r from public.renforts where id = p_id for update;
  if not found then
    raise exception 'Demande introuvable.';
  end if;
  if not (public.est_admin() or droits.peut('exposants', 'ecriture', r.exposant_id::text)) then
    raise exception 'Accès refusé.';
  end if;
  if r.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà reçu une réponse.';
  end if;
  update public.renforts set
    statut = case when p_accorde then 'accorde' else 'refuse' end,
    reponse = public.texte_propre(p_reponse, 500),
    traite_par = public.email_connecte(),
    traite_le = now()
  where id = p_id;
  if p_accorde then
    if r.objet = 'equipe' then
      update public.exposants set equipe_max = least(8, equipe_max + r.nombre) where id = r.exposant_id;
    else
      update public.exposants set vehicules_max = least(4, vehicules_max + r.nombre) where id = r.exposant_id;
    end if;
  end if;
end;
$$;

revoke execute on function public.renfort_demander(text, int, text) from public, anon;
revoke execute on function public.renfort_traiter(uuid, boolean, text) from public, anon;
grant execute on function public.renfort_demander(text, int, text) to authenticated;
grant execute on function public.renfort_traiter(uuid, boolean, text) to authenticated;

-- Les plafonds remplacent 4 personnes et 2 véhicules dans l'enregistrement du dossier
do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := replace(v_def,
    E'jsonb_array_length(d -> ''equipe'') > 4 then\n        raise exception ''L''''équipe compte 4 personnes au maximum.'';',
    E'(select count(*) from jsonb_array_elements(d -> ''equipe'') z where public.texte_propre(z.value ->> ''prenom'', 80) is not null or public.texte_propre(z.value ->> ''nom'', 80) is not null) > (select x.equipe_max from public.exposants x where x.id = v_id) then\n'
    || E'        raise exception ''Votre équipe compte % personnes au maximum. Pour une de plus, faites la demande sur cette page.'', (select x.equipe_max from public.exposants x where x.id = v_id);');
  v_neuf := replace(v_neuf,
    E'jsonb_array_length(d -> ''vehicules'') > 2 then\n        raise exception ''Deux véhicules au maximum.'';',
    E'(select count(*) from jsonb_array_elements(d -> ''vehicules'') z where public.texte_propre(z.value ->> ''type'', 80) is not null or public.texte_propre(z.value ->> ''plaque'', 20) is not null) > (select x.vehicules_max from public.exposants x where x.id = v_id) then\n'
    || E'        raise exception ''Vous avez % véhicule(s) autorisé(s). Pour un de plus, faites la demande sur cette page.'', (select x.vehicules_max from public.exposants x where x.id = v_id);');
  if v_neuf = v_def or position('equipe_max' in v_neuf) = 0 or position('vehicules_max' in v_neuf) = 0 then
    raise exception 'prive.dossier_enregistrer : remplacements non appliqués (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;

-- ======================================================================
-- 20261213170000_autres_liens.sql
-- ======================================================================
-- Espace exposant · Ma communication : liens en plus d'Instagram, Facebook, TikTok et du site (demande de Morgan du 11/12/2026).
--   exposants.autres_liens : jusqu'à 4 liens { type: linkedin | youtube | pinterest | autre, url: https://… }
-- Facultatifs comme tous les liens. Enregistrés par prive.dossier_enregistrer (section communication) et repris
-- dans le contenu de la fiche publique (prive.contenu_public).

alter table public.exposants
  add column if not exists autres_liens jsonb not null default '[]'::jsonb check (jsonb_typeof(autres_liens) = 'array' and jsonb_array_length(autres_liens) <= 4);

-- Nettoie la liste envoyée : types connus, adresses http(s) seulement, 4 au plus, lignes vides ignorées
create or replace function prive.liens_propres(p jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('type', t, 'url', u) order by n)
      from (
        select n, t, u
          from (
            select n, case when (x ->> 'type') in ('linkedin', 'youtube', 'pinterest', 'autre') then x ->> 'type' else 'autre' end t,
                   public.texte_propre(x ->> 'url', 300) u
              from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as a(x, n)
             where jsonb_typeof(x) = 'object'
          ) brut
         where u ~* '^https?://[^[:space:]]+$'
         order by n
         limit 4
      ) l), '[]'::jsonb);
$$;
revoke execute on function prive.liens_propres(jsonb) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := replace(v_def,
    E'tiktok      = case when d ? ''tiktok''      then public.texte_propre(d ->> ''tiktok'', 200)      else tiktok end,',
    E'tiktok      = case when d ? ''tiktok''      then public.texte_propre(d ->> ''tiktok'', 200)      else tiktok end,\n'
    || E'      autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,');
  if v_neuf = v_def then
    raise exception 'prive.dossier_enregistrer : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;

  select pg_get_functiondef('prive.contenu_public(uuid)'::regprocedure) into v_def;
  v_neuf := replace(v_def, E'''tiktok'', e.tiktok, ''site'', e.site,', E'''tiktok'', e.tiktok, ''site'', e.site, ''autres_liens'', e.autres_liens,');
  if v_neuf = v_def then
    raise exception 'prive.contenu_public : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;

-- ======================================================================
-- 20261213180000_messages_lus_avis.sql
-- ======================================================================
-- Espace exposant · messages et avis (demande de Morgan du 11/12/2026)
-- 1. demandes.lu_le : l'exposant a vu la réponse de FLORE. public.espace_messages_lus() la marque quand il ouvre
--    la fenêtre de discussion ; l'espace affiche une pastille tant qu'une réponse n'est pas lue.
-- 2. Avis e-mail (toujours derrière parametres.notifications_actives, faux tant que Morgan n'a pas donné son feu vert) :
--    en plus des réponses et demandes de FLORE, la réponse à une demande de renfort, la place confirmée (paiement reçu)
--    et la fiche publiée sur le site. L'e-mail reste neutre : « Vous avez du nouveau dans votre espace exposant ».

alter table public.demandes add column if not exists lu_le timestamptz;

create or replace function public.espace_messages_lus()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  n int;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  update public.demandes set lu_le = now()
   where exposant_id = v_id and reponse is not null and (lu_le is null or lu_le < repondu_le);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.espace_messages_lus() from public, anon;
grant execute on function public.espace_messages_lus() to authenticated;

alter table public.notifications drop constraint if exists notifications_motif_check;
alter table public.notifications add constraint notifications_motif_check
  check (motif in ('reponse', 'demande_flore', 'message_flore', 'renfort', 'place_confirmee', 'fiche_publiee'));

create or replace function prive.notifier_renfort()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.statut = 'en_attente' and new.statut <> 'en_attente' then
    perform prive.notifier(new.exposant_id, 'renfort');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_exposant_etapes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.facture_ticket = 'payee' and old.facture_ticket is distinct from 'payee' then
    perform prive.notifier(new.id, 'place_confirmee');
  end if;
  if new.fiche_publique_le is not null and new.fiche_publique_le is distinct from old.fiche_publique_le then
    perform prive.notifier(new.id, 'fiche_publiee');
  end if;
  return null;
end;
$$;
revoke execute on function prive.notifier_renfort(), prive.notifier_exposant_etapes() from public, anon, authenticated;
drop trigger if exists renforts_notifier on public.renforts;
create trigger renforts_notifier after update of statut on public.renforts for each row execute function prive.notifier_renfort();
drop trigger if exists exposants_notifier_etapes on public.exposants;
create trigger exposants_notifier_etapes after update of facture_ticket, fiche_publique_le on public.exposants
  for each row execute function prive.notifier_exposant_etapes();

-- ======================================================================
-- 20261213190000_produits_modifies_flore.sql
-- ======================================================================
-- Produits modifiés par FLORE : « à confirmer par l'exposant » (décision de Morgan du 11/12/2026).
-- Les mentions (sans gluten, sans lactose, vegan), les allergènes et la composition engagent l'exposant (déclaration sur
-- l'honneur). Quand quelqu'un d'autre que l'exposant les change ou ajoute un produit, la base le marque :
--   produits.a_confirmer      : vrai tant que l'exposant n'a pas confirmé
--   produits.modifie_flore_le : quand, produits.modifie_flore_par : qui (adresse de l'équipe)
-- L'exposant lève la marque en confirmant (public.produit_confirmer) ou en modifiant lui-même ces informations.
-- Tant qu'un produit attend sa confirmation, la fiche publique ne peut pas être publiée (prive.fiche_publique_manques).
-- Les écritures sans session (service, migrations) ne marquent rien.

alter table public.produits
  add column if not exists a_confirmer boolean not null default false,
  add column if not exists modifie_flore_le timestamptz,
  add column if not exists modifie_flore_par text;

create or replace function droits.produit_modifie_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := public.email_connecte();
  v_expo boolean := public.mon_exposant_id() is not distinct from new.exposant_id;
  v_change boolean;
begin
  -- Confirmation par l'exposant (public.produit_confirmer) : seule voie pour lever la marque sans changement
  if current_setting('flore.confirmer', true) = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    v_change := true;
  else
    v_change := row(old.nom, old.sans_gluten, old.sans_lactose, old.vegan, old.allergenes, old.composition, old.ingredients,
                    old.emballe, old.etiquettes, old.source)
                is distinct from
                row(new.nom, new.sans_gluten, new.sans_lactose, new.vegan, new.allergenes, new.composition, new.ingredients,
                    new.emballe, new.etiquettes, new.source);
  end if;
  if v_qui is null or not v_change then
    -- Personne de connecté, ou rien d'engageant n'a changé : la marque ne bouge pas (sauf par produit_confirmer)
    if tg_op = 'UPDATE' then
      new.a_confirmer := old.a_confirmer; new.modifie_flore_le := old.modifie_flore_le; new.modifie_flore_par := old.modifie_flore_par;
    else
      new.a_confirmer := false; new.modifie_flore_le := null; new.modifie_flore_par := null;
    end if;
  elsif v_expo then
    -- L'exposant a lui-même changé ces informations : elles sont de nouveau les siennes
    new.a_confirmer := false;
    if tg_op = 'UPDATE' then new.modifie_flore_le := old.modifie_flore_le; new.modifie_flore_par := old.modifie_flore_par; end if;
  else
    new.a_confirmer := true; new.modifie_flore_le := now(); new.modifie_flore_par := v_qui;
  end if;
  return new;
end;
$$;
revoke execute on function droits.produit_modifie_flore() from public, anon, authenticated;
drop trigger if exists produit_modifie_flore on public.produits;
create trigger produit_modifie_flore before insert or update on public.produits
  for each row execute function droits.produit_modifie_flore();

-- L'exposant confirme un produit (ou tous, p_id null) modifié par FLORE
create or replace function public.produit_confirmer(p_id uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  n int;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  perform set_config('flore.confirmer', '1', true);
  update public.produits set a_confirmer = false
   where exposant_id = v_id and a_confirmer and (p_id is null or id = p_id);
  get diagnostics n = row_count;
  perform set_config('flore.confirmer', '', true);
  return n;
end;
$$;
revoke execute on function public.produit_confirmer(uuid) from public, anon;
grant execute on function public.produit_confirmer(uuid) to authenticated;

-- Publication bloquée tant qu'un produit attend la confirmation de l'exposant
do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.fiche_publique_manques(uuid)'::regprocedure) into v_def;
  v_neuf := replace(v_def, E'  return v_manques;\nend;',
    E'  if exists (select 1 from public.produits x where x.exposant_id = p_id and x.a_confirmer) then\n'
    || E'    v_manques := v_manques || jsonb_build_object(''code'', ''produits_a_confirmer'', ''texte'', ''un produit modifié par FLORE attend la confirmation de l''''exposant'');\n'
    || E'  end if;\n  return v_manques;\nend;');
  if v_neuf = v_def then
    raise exception 'prive.fiche_publique_manques : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;

-- ======================================================================
-- 20261213200000_espace_demande.sql
-- ======================================================================
-- Choix de l'espace par l'exposant (demande de Morgan du 11/12/2026)
-- FLORE place l'exposant dans un espace à l'activation (exposants.espace, inchangé). L'exposant peut demander à changer
-- (Jardin des Saveurs, Boutique ou Cocon) avec un mot d'explication ; l'équipe accepte (l'espace change) ou refuse.
--   exposants.espace_demande         : l'espace demandé
--   exposants.espace_demande_motif   : pourquoi
--   exposants.espace_demande_le      : quand
--   exposants.espace_demande_statut  : en_attente | accorde | refuse
--   exposants.espace_demande_reponse : réponse de FLORE, visible par l'exposant
-- L'exposant passe par public.espace_demander ; l'équipe par public.espace_demande_traiter (droit d'écriture Exposants).

alter table public.exposants
  add column if not exists espace_demande text check (espace_demande in ('jardin', 'boutique', 'cocon')),
  add column if not exists espace_demande_motif text check (espace_demande_motif is null or char_length(espace_demande_motif) <= 500),
  add column if not exists espace_demande_le timestamptz,
  add column if not exists espace_demande_statut text check (espace_demande_statut in ('en_attente', 'accorde', 'refuse')),
  add column if not exists espace_demande_reponse text check (espace_demande_reponse is null or char_length(espace_demande_reponse) <= 500);

alter table public.notifications drop constraint if exists notifications_motif_check;
alter table public.notifications add constraint notifications_motif_check
  check (motif in ('reponse', 'demande_flore', 'message_flore', 'renfort', 'place_confirmee', 'fiche_publiee', 'espace'));

create or replace function public.espace_demander(p_espace text, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  e public.exposants;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  if p_espace not in ('jardin', 'boutique', 'cocon') then
    raise exception 'Espace inconnu.';
  end if;
  select * into e from public.exposants where id = v_id;
  if e.espace is not distinct from p_espace then
    raise exception 'Vous êtes déjà dans cet espace.';
  end if;
  if e.espace_demande_statut = 'en_attente' then
    raise exception 'Une demande est déjà en attente : FLORE vous répond ici.';
  end if;
  update public.exposants set
    espace_demande = p_espace,
    espace_demande_motif = public.texte_propre(p_motif, 500),
    espace_demande_le = now(),
    espace_demande_statut = 'en_attente',
    espace_demande_reponse = null
  where id = v_id;
end;
$$;

create or replace function public.espace_demande_traiter(p_exposant_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exposants;
begin
  if not (public.est_admin() or droits.peut('exposants', 'ecriture', p_exposant_id::text)) then
    raise exception 'Accès refusé.';
  end if;
  select * into e from public.exposants where id = p_exposant_id for update;
  if not found or e.espace_demande_statut is distinct from 'en_attente' then
    raise exception 'Aucune demande en attente.';
  end if;
  update public.exposants set
    espace = case when p_accorde then e.espace_demande else espace end,
    espace_demande_statut = case when p_accorde then 'accorde' else 'refuse' end,
    espace_demande_reponse = public.texte_propre(p_reponse, 500)
  where id = p_exposant_id;
  perform prive.notifier(p_exposant_id, 'espace');
end;
$$;

revoke execute on function public.espace_demander(text, text) from public, anon;
revoke execute on function public.espace_demande_traiter(uuid, boolean, text) from public, anon;
grant execute on function public.espace_demander(text, text) to authenticated;
grant execute on function public.espace_demande_traiter(uuid, boolean, text) to authenticated;

-- ======================================================================
-- 20261213210000_espace_comptable.sql
-- ======================================================================
-- FLORE 2027 · QG · Espace « Comptable » (demande de Morgan du 11/12/2026 : « on fait comme avec Lény, un espace
-- hyper facile » pour la comptable, au lieu d'un long e-mail).
--
--   rubrique « comptable »   seule rubrique de ce compte : les questions, rien d'autre (ni BP, ni exposants, ni contrats)
--   questions_compta         une question, son contexte, l'enjeu, l'échéance ; la réponse de la comptable
--   compta_repondre()        la comptable répond (ou indique qu'elle vérifie) ; journalisé dans le champ repondu_par
--   compta_question_vue()    Morgan marque une réponse comme lue
--
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.
-- La table est créée vide : les questions se remplissent dans la base, jamais dans ce dépôt public.

-- ===========================================================================
-- 1. La rubrique « comptable »
-- ===========================================================================
create or replace function droits.rubriques_qg()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
               'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo', 'presse',
               'comptable']
$$;

alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable'));

-- ===========================================================================
-- 2. La table
-- ===========================================================================
create table public.questions_compta (
  num              integer primary key check (num between 1 and 10000),
  theme            text not null check (char_length(btrim(theme)) between 1 and 80),
  question         text not null check (char_length(btrim(question)) between 1 and 2000),
  contexte         text check (char_length(contexte) <= 3000),
  enjeu            text check (char_length(enjeu) <= 200),
  echeance         date,
  priorite         smallint not null default 2 check (priorite between 1 and 3),
  reponse          text check (char_length(reponse) <= 6000),
  statut           text not null default 'a_traiter' check (statut in ('a_traiter', 'en_verification', 'repondu', 'close')),
  repondu_le       timestamptz,
  repondu_par      text check (char_length(repondu_par) <= 200),
  vu_par_morgan_le timestamptz,
  ordre            integer not null default 0,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now()
);
create index questions_compta_tri on public.questions_compta (statut, priorite, echeance, ordre, num);

create or replace function droits.questions_compta_maj()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  return new;
end;
$$;
create trigger questions_compta_maj before update on public.questions_compta
  for each row execute function droits.questions_compta_maj();

-- ===========================================================================
-- 3. Règles d'accès : lecture pour la rubrique, écriture directe pour l'admin complet seulement
-- ===========================================================================
alter table public.questions_compta enable row level security;

create policy questions_compta_lecture on public.questions_compta for select to authenticated
  using ((select public.peut('comptable', 'lecture')) or (select public.est_admin_complet()));
create policy questions_compta_ajout on public.questions_compta for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy questions_compta_modif on public.questions_compta for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy questions_compta_suppr on public.questions_compta for delete to authenticated
  using ((select public.est_admin_complet()));

revoke all on public.questions_compta from anon;
grant select, insert, update, delete on public.questions_compta to authenticated;
grant all on public.questions_compta to service_role;

-- ===========================================================================
-- 4. Fonctions
-- ===========================================================================
-- La comptable répond : p_statut 'repondu' (réponse obligatoire) ou 'en_verification' (« je vérifie », note facultative)
create or replace function public.compta_repondre(p_num integer, p_reponse text, p_statut text default 'repondu')
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text;
  v_q   public.questions_compta;
begin
  if not (public.peut('comptable', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_statut not in ('repondu', 'en_verification') then
    raise exception 'Statut inconnu.';
  end if;
  if p_statut = 'repondu' and char_length(btrim(coalesce(p_reponse, ''))) = 0 then
    raise exception 'Écrivez votre réponse.';
  end if;
  if char_length(coalesce(p_reponse, '')) > 6000 then
    raise exception 'Réponse trop longue (6 000 caractères au plus).';
  end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  update public.questions_compta
     set reponse     = nullif(btrim(coalesce(p_reponse, '')), ''),
         statut      = p_statut,
         repondu_le  = now(),
         repondu_par = v_qui
   where num = p_num and statut <> 'close'
  returning * into v_q;
  if not found then raise exception 'Question introuvable ou close.'; end if;
  return v_q;
end;
$$;

-- Morgan : réponse lue (et, s'il le souhaite, question close)
create or replace function public.compta_question_vue(p_num integer, p_close boolean default false)
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.questions_compta;
begin
  if not public.est_admin_complet() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  update public.questions_compta
     set vu_par_morgan_le = now(),
         statut = case when p_close then 'close' else statut end
   where num = p_num
  returning * into v_q;
  if not found then raise exception 'Question introuvable.'; end if;
  return v_q;
end;
$$;

revoke all on function public.compta_repondre(integer, text, text) from public, anon;
revoke all on function public.compta_question_vue(integer, boolean) from public, anon;
grant execute on function public.compta_repondre(integer, text, text) to authenticated;
grant execute on function public.compta_question_vue(integer, boolean) to authenticated;

-- ======================================================================
-- 20261213220000_raccourcis_corbeille.sql
-- ======================================================================
-- FLORE 2027 · QG · Corbeille des raccourcis (« Applications ») : demande de Morgan du 11/12/2026,
-- « une croix + une confirmation de suppression et une corbeille de 30 jours avant suppression définitive ».
-- Un raccourci jeté garde sa ligne avec la date de mise à la corbeille : l'admin peut le restaurer pendant 30 jours,
-- les membres ne le voient plus. Passé 30 jours, raccourcis_purger() l'efface pour de bon (appelée par le QG à l'ouverture).

alter table public.raccourcis add column if not exists supprime_le timestamptz;
create index if not exists raccourcis_corbeille on public.raccourcis (supprime_le) where supprime_le is not null;

-- Lecture : l'admin complet voit tout (corbeille comprise) ; un membre ne voit jamais un raccourci jeté
drop policy if exists raccourcis_lecture on public.raccourcis;
create policy raccourcis_lecture on public.raccourcis for select to authenticated
  using ((select public.est_admin_complet()) or (supprime_le is null and not admin_seul and (select public.peut(rubrique, 'lecture'))));

-- Purge des raccourcis jetés depuis plus de 30 jours (admin complet seulement) ; renvoie le nombre effacé
create or replace function public.raccourcis_purger()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à un admin complet.' using errcode = '42501';
  end if;
  delete from public.raccourcis where supprime_le is not null and supprime_le < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.raccourcis_purger() from public, anon;
grant execute on function public.raccourcis_purger() to authenticated;

-- ======================================================================
-- 20261214010000_actions.sql
-- ======================================================================
-- Prochaines actions de Morgan : une seule liste, affichée sur le Tableau de bord du QG. Demande de Morgan du 11/12/2026
-- (« il ne faut pas que j'aie trop de listes de partout ») : elle remplace la liste écrite en dur dans le Verdict du BP
-- et le « À faire » de l'onglet Marketing. Les actions portent des montants et des contrats : admin complet seulement,
-- en lecture comme en écriture. Rien pour anon. Les données ne sont pas dans le dépôt : elles sont saisies en base.
-- Une action faite garde sa date (fait_le) ; une action jetée part dans la corbeille (supprime_le), purgée après 30 jours.

create table public.actions (
  id          uuid primary key default gen_random_uuid(),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  detail      text check (detail is null or char_length(detail) <= 1500),
  echeance    date,
  lien        text check (lien is null or (char_length(lien) <= 300 and lien ~ '^(#/[a-z0-9_/-]{0,80}|https://[^[:space:]<>"]{4,})$')),
  source      text not null default 'morgan' check (source in ('morgan', 'bp', 'marketing', 'claude')),
  ordre       integer not null default 0,
  fait_le     timestamptz,
  supprime_le timestamptz,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now()
);
create index actions_ouvertes on public.actions (echeance nulls last, ordre) where fait_le is null and supprime_le is null;

create or replace function droits.actions_maj() returns trigger language plpgsql set search_path = '' as $$
begin new.maj_le := now(); return new; end; $$;
create trigger actions_maj before update on public.actions for each row execute function droits.actions_maj();

alter table public.actions enable row level security;
create policy actions_lecture on public.actions for select to authenticated using ((select public.est_admin_complet()));
create policy actions_ajout on public.actions for insert to authenticated with check ((select public.est_admin_complet()));
create policy actions_modif on public.actions for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy actions_suppr on public.actions for delete to authenticated using ((select public.est_admin_complet()));

revoke all on table public.actions from public, anon, authenticated;
grant select, insert, update, delete on public.actions to authenticated;
grant all on public.actions to service_role;

create trigger actions_journal after insert or update or delete on public.actions
  for each row execute function droits.journaliser();

create or replace function public.actions_purger() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; begin
  if not public.est_admin_complet() then raise exception 'Réservé à un admin complet.' using errcode = '42501'; end if;
  delete from public.actions where supprime_le is not null and supprime_le < now() - interval '30 days';
  get diagnostics n = row_count; return n; end; $$;
revoke all on function public.actions_purger() from public, anon;
grant execute on function public.actions_purger() to authenticated;

comment on table public.actions is 'Prochaines actions de Morgan (Tableau de bord) : admin complet seulement.';

-- ======================================================================
-- 20261214020000_radios_equipes.sql
-- ======================================================================
-- Moyens de communication du jour J : numéro du talkie (T01 à T12, Motorola) ou du casque (C01 à C06, Holyland)
-- porté par une personne. Un numéro ne peut être porté que par une seule personne.
-- Les droits restent ceux de la table personnes (RLS existante, rubrique équipes).
alter table public.personnes add column if not exists radio text;
alter table public.personnes drop constraint if exists personnes_radio_format;
alter table public.personnes add constraint personnes_radio_format
  check (radio is null or radio ~ '^(T(0[1-9]|1[0-2])|C0[1-6])$');
create unique index if not exists personnes_radio_unique on public.personnes (radio) where radio is not null;
comment on column public.personnes.radio is 'Talkie T01-T12 (Motorola) ou casque C01-C06 (Holyland) porté le jour J.';

-- ======================================================================
-- 20261214030000_fiche_mini_site.sql
-- ======================================================================
-- Fiche exposant publique = mini-site de l'exposant (validé par Morgan le 12/12/2026, « go »).
-- L'exposant renseigne lui-même, depuis son espace :
--   · une photo par produit                      → documents.type 'produit' (100 au plus), produits.photo_document
--   · une photo de couverture                    → documents.type 'couverture' (1 au plus), exposants.couverture_point (point à garder visible)
--   · la couleur de sa fiche (facultative)       → exposants.couleur_fiche (#rrggbb)
--   · où le trouver toute l'année                → exposants.lieu_physique { type, nom, adresse, code_postal, ville, google_maps }
--   · son accord pour figurer dans le Guide      → exposants.guide_accord
-- Jamais d'horaires : FLORE ne les stocke pas et ne les annonce pas (seul le lien Google Maps de l'exposant y mène).
-- Tout passe dans le contenu de la fiche publique (prive.contenu_public), avec la provenance (source) de chaque produit.
-- Aucun envoi, aucun droit nouveau pour anon.

-- ---------------------------------------------------------------------------
-- 1. Nouvelles rubriques de fichiers
-- ---------------------------------------------------------------------------
alter table public.documents drop constraint documents_type_check;
alter table public.documents add constraint documents_type_check
  check (type in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit'));

drop policy if exists "flore_exposant_envoie_dans_son_dossier" on storage.objects;
create policy "flore_exposant_envoie_dans_son_dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = (public.mon_exposant_id())::text
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit')
    and not public.fiche_verrouillee()
  );

drop policy if exists "flore_equipe_envoie_pour_exposant" on storage.objects;
create policy "flore_equipe_envoie_pour_exposant"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit')
    and public.peut_modifier_exposant(droits.uuid_ou_null((storage.foldername(name))[1]))
  );

-- ---------------------------------------------------------------------------
-- 2. Colonnes
-- ---------------------------------------------------------------------------
alter table public.exposants
  add column if not exists couleur_fiche    text check (couleur_fiche ~ '^#[0-9a-f]{6}$'),
  add column if not exists couverture_point text check (couverture_point ~ '^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$'),
  add column if not exists lieu_physique    jsonb not null default '{}'::jsonb
    check (jsonb_typeof(lieu_physique) = 'object' and char_length(lieu_physique::text) <= 2000),
  add column if not exists guide_accord     boolean not null default false;

alter table public.produits
  add column if not exists photo_document uuid references public.documents (id) on delete set null;
create index if not exists produits_photo_document_idx on public.produits (photo_document);

-- ---------------------------------------------------------------------------
-- 3. Nettoyage des valeurs envoyées
-- ---------------------------------------------------------------------------
-- Couleur : #rrggbb en minuscules, sinon rien (la fiche prend alors la couleur du logo)
create or replace function prive.couleur_propre(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^#[0-9a-f]{6}$' then lower(btrim(p)) end;
$$;
revoke execute on function prive.couleur_propre(text) from public, anon, authenticated;

-- Point de la couverture à garder visible : « x% y% », sinon rien (centre)
create or replace function prive.point_propre(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when btrim(coalesce(p, '')) ~ '^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$' then btrim(p) end;
$$;
revoke execute on function prive.point_propre(text) from public, anon, authenticated;

-- Lieu toute l'année : types connus, textes bornés, lien Google Maps seulement s'il mène bien à Google Maps (https)
create or replace function prive.lieu_propre(p jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when jsonb_typeof(p) <> 'object' then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
    'type', case when (p ->> 'type') in ('boutique', 'restaurant', 'atelier', 'marches', 'en_ligne', 'magasins') then p ->> 'type' end,
    'nom', public.texte_propre(p ->> 'nom', 120),
    'adresse', public.texte_propre(p ->> 'adresse', 200),
    'code_postal', public.texte_propre(p ->> 'code_postal', 12),
    'ville', public.texte_propre(p ->> 'ville', 120),
    'google_maps', case when public.texte_propre(p ->> 'google_maps', 500)
                             ~ '^https://(www\.google\.[a-z.]+/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl/maps|g\.page)/[^[:space:]]*$'
                        then public.texte_propre(p ->> 'google_maps', 500) end)) end;
$$;
revoke execute on function prive.lieu_propre(jsonb) from public, anon, authenticated;

-- Photo d'un produit : seulement un fichier « produit » de ce même exposant, sinon rien
create or replace function prive.photo_produit(p_exposant uuid, p_doc text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
    from public.documents d
   where p_doc ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and d.id = p_doc::uuid
     and d.exposant_id = p_exposant
     and d.type = 'produit';
$$;
revoke execute on function prive.photo_produit(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Enregistrement (prive.dossier_enregistrer) et fiche publique (prive.contenu_public)
-- ---------------------------------------------------------------------------
do $$
declare
  v_def  text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := v_def;

  -- Rubriques de fichiers et nombre maximum
  v_neuf := replace(v_neuf,
    E'''hygiene'', ''certification'', ''autre''];',
    E'''hygiene'', ''certification'', ''autre'', ''couverture'', ''produit''];');
  v_neuf := replace(v_neuf,
    E'when ''etiquette'' then 150 else 5 end;',
    E'when ''etiquette'' then 150 when ''couverture'' then 1 when ''produit'' then 100 else 5 end;');

  -- Communication : couleur, point de la couverture, lieu toute l'année, accord Guide
  v_neuf := replace(v_neuf,
    E'autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,',
    E'autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,\n'
    || E'      couleur_fiche    = case when d ? ''couleur_fiche''    then prive.couleur_propre(d ->> ''couleur_fiche'')  else couleur_fiche end,\n'
    || E'      couverture_point = case when d ? ''couverture_point'' then prive.point_propre(d ->> ''couverture_point'') else couverture_point end,\n'
    || E'      lieu_physique    = case when d ? ''lieu_physique''    then prive.lieu_propre(d -> ''lieu_physique'')      else lieu_physique end,\n'
    || E'      guide_accord     = case when d ? ''guide_accord''     then coalesce((d ->> ''guide_accord'')::boolean, false) else guide_accord end,');

  -- Produits : photo (création et mise à jour)
  v_neuf := replace(v_neuf,
    E'ingredients, emballe, etiquettes, fabrication, conservation)',
    E'ingredients, emballe, etiquettes, fabrication, conservation, photo_document)');
  v_neuf := replace(v_neuf,
    E'then v_item ->> ''conservation'' end);',
    E'then v_item ->> ''conservation'' end,\n                  prive.photo_produit(v_id, v_item ->> ''photo_document''));');
  v_neuf := replace(v_neuf,
    E'else conservation end\n          where id = v_prod_id',
    E'else conservation end,\n'
    || E'            photo_document = case when v_item ? ''photo_document'' then prive.photo_produit(v_id, v_item ->> ''photo_document'') else photo_document end\n'
    || E'          where id = v_prod_id');

  if (select count(*) from unnest(array[
        'couverture'', ''produit''];', 'when ''produit'' then 100', 'prive.couleur_propre(', 'prive.lieu_propre(',
        'conservation, photo_document)', 'prive.photo_produit(v_id, v_item ->> ''photo_document''));',
        'photo_document = case when v_item ? ''photo_document''']) m where position(m in v_neuf) > 0) <> 7 then
    raise exception 'prive.dossier_enregistrer : un remplacement n''a pas été appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;

  -- Fiche publique
  select pg_get_functiondef('prive.contenu_public(uuid)'::regprocedure) into v_def;
  v_neuf := v_def;
  v_neuf := replace(v_neuf,
    E'''emplacement'', e.numero_emplacement,',
    E'''emplacement'', e.numero_emplacement,\n'
    || E'           ''couleur'', e.couleur_fiche, ''couverture_point'', e.couverture_point,\n'
    || E'           ''lieu_physique'', case when e.lieu_physique ? ''adresse'' or e.lieu_physique ? ''type'' then e.lieu_physique end,\n'
    || E'           ''guide_accord'', e.guide_accord,');
  v_neuf := replace(v_neuf,
    E'd.type in (''logo'', ''photo'') and d.etat <> ''a_refaire'')',
    E'd.type in (''logo'', ''photo'', ''couverture'') and d.etat <> ''a_refaire'')');
  v_neuf := replace(v_neuf,
    E'''prix_public'', x.prix_public, ''format_mini'', x.format_mini))',
    E'''prix_public'', x.prix_public, ''format_mini'', x.format_mini, ''source'', x.source,\n'
    || E'                       ''photo'', case when e.autorisation_visuels and exists (select 1 from public.documents d\n'
    || E'                                         where d.id = x.photo_document and d.etat <> ''a_refaire'') then x.photo_document end))');
  if (select count(*) from unnest(array['''couleur'', e.couleur_fiche', '''couverture'') and d.etat', '''source'', x.source']) m
       where position(m in v_neuf) > 0) <> 3 then
    raise exception 'prive.contenu_public : un remplacement n''a pas été appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;

-- ======================================================================
-- 20261214040000_m1_logistique.sql
-- ======================================================================
-- Classement au feu M1 : posé là où il a un sens (demande de Morgan du 13/12/2026)
-- Avant : une case dans Mes engagements, cochée par tous, même par un exposant qui n'apporte qu'une caisse.
-- Après : dans Ma logistique, juste sous « Ce que vous apportez », et seulement si l'exposant apporte des nappes,
-- une décoration, une enseigne ou un kakémono (condition « contient » sur la réponse `materiel`).
-- Même identifiant (classement_m1) : les réponses déjà données restent valables. Données seulement, aucune structure.
-- Sans effet si le formulaire n'a pas de question classement_m1.
update public.parametres p
   set formulaire = (
     select jsonb_agg(
              case when f.q ->> 'id' = 'classement_m1'
                   then jsonb_build_object(
                     'id', 'classement_m1',
                     'section', 'logistique',
                     'bloc', 'materiel',
                     'type', 'case',
                     'obligatoire', true,
                     'si', jsonb_build_object('champ', 'materiel', 'contient', jsonb_build_array('nappes', 'deco', 'enseigne')),
                     'libelle', 'Mes nappes, tissus, décors, enseigne ou kakémono sont classés au feu M1 (ou classe B en norme européenne), et j''en garde la preuve sur mon stand : étiquette, facture ou certificat.',
                     'aide', 'Pourquoi : dans un hall plein de monde, un tissu qui s''enflamme est le premier risque d''incendie. Le jour J, un élément sans preuve est retiré, votre stand reste ouvert. Une nappe en coton ordinaire n''est pas M1 : cherchez la mention « M1 » à l''achat, ou un spray ignifugeant vendu avec son attestation.')
                   else f.q end
              -- juste après « Ce que vous apportez » (materiel), dont elle dépend
              order by case when f.q ->> 'id' = 'classement_m1'
                            then coalesce((select m.n from jsonb_array_elements(p.formulaire) with ordinality m(q, n) where m.q ->> 'id' = 'materiel'), f.n) + 0.5
                            else f.n end)
       from jsonb_array_elements(p.formulaire) with ordinality f(q, n))
 where exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'classement_m1');

-- ======================================================================
-- 20261214050000_responsable_prenom_nom.sql
-- ======================================================================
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

-- ======================================================================
-- 20261214060000_questions_ainterexpo_jourj.sql
-- ======================================================================
-- Questions à Ainterexpo qui manquaient (13/12/2026), venues de la FAQ exposant « Vos questions » :
-- gardiennage la nuit du 16 au 17/04, arrivée tardive d'un exposant, huiles de friture usagées.
-- Les autres doutes de la FAQ (cuisson, gaz, extincteur, M1, démontage, Wi-Fi, parking) y sont déjà : 18 à 54.
-- Aucun envoi : la ligne apparaît seulement dans l'onglet Questions de l'espace Ainterexpo. Rejouable sans doublon.
do $$
begin
perform set_config('flore.qui', 'claude', true);
insert into public.questions_site (num, theme, question, ce_qu_on_sait, source, ordre) values
  (55, 'Montage et services',
   'Gardiennage : les halls sont-ils surveillés la nuit du 16 au 17/04 ? Les exposants qui s''installent la veille peuvent-ils laisser leur matériel et leur marchandise sur le stand ?',
   null, 'FAQ exposants, 13/12/2026', 405),
  (56, 'Montage et services',
   'Un exposant en retard le 17/04 : jusqu''à quelle heure peut-il encore décharger et s''installer, sachant que le public entre à 11h ?',
   'Permanence technique dès 7h le 17/04.', 'devis du 29/07/2026', 395),
  (57, 'Montage et services',
   'Huiles de friture usagées : y a-t-il un point de collecte sur le site, ou l''exposant les remporte ?',
   null, 'FAQ exposants, 13/12/2026', 415)
on conflict (num) do nothing;
end;
$$;

-- ======================================================================
-- 20261214070000_paiements.sql
-- ======================================================================
-- Paiements des exposants (13/12/2026) : deux paiements par exposant, l'emplacement puis les options.
--
-- Parcours : FLORE autorise le paiement (ligne « autorise », la facture est à créer dans Pennylane),
-- dépose la facture PDF et colle le lien de paiement Pennylane (statut « a_regler »), l'exposant paie,
-- FLORE clique « Payé » (statut « paye »). La base reporte l'état sur exposants.facture_ticket /
-- facture_options : la place se confirme toute seule (place_confirmee_le, déclencheur existant).
--
-- Les factures sont toujours créées par Pennylane, jamais par cette base. Aucun IBAN ici : il est sur la facture.
-- Lecture et écriture réservées aux admins complets ; l'exposant lit les siennes par prive.fiche_json,
-- sans note interne ni auteur, et ne voit le lien que tant que la facture est à régler.
-- Les factures PDF vont dans le bucket privé « exposants », rubrique <exposant_id>/facture/ :
-- l'exposant peut les lire, jamais les envoyer ni les supprimer.

create table public.paiements (
  id              uuid primary key default gen_random_uuid(),
  exposant_id     uuid not null references public.exposants (id) on delete cascade,
  objet           text not null check (objet in ('emplacement', 'options', 'complement')),
  libelle         text check (char_length(libelle) <= 200),
  montant_ht      numeric(10, 2) not null check (montant_ht >= 0 and montant_ht <= 100000),
  tva             numeric(5, 4) not null default 0.2 check (tva >= 0 and tva <= 1),
  lignes          jsonb not null default '[]'::jsonb check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) <= 60),
  statut          text not null default 'autorise' check (statut in ('autorise', 'a_regler', 'paye', 'rembourse', 'annule')),
  facture_numero  text check (char_length(facture_numero) <= 60),
  facture_chemin  text check (char_length(facture_chemin) <= 300),
  lien_paiement   text check (lien_paiement is null or (lien_paiement ~ '^https://[^[:space:]<>"]+$' and char_length(lien_paiement) <= 500)),
  lien_expire_le  date,
  moyen           text check (moyen in ('carte', 'virement')),
  autorise_le     timestamptz not null default now(),
  autorise_par    text,
  envoye_le       timestamptz,
  paye_le         timestamptz,
  paye_par        text,
  rembourse_le    timestamptz,
  note_interne    text check (char_length(note_interne) <= 2000),
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now()
);
comment on table public.paiements is 'Paiements des exposants (emplacement, options, complément) : facture Pennylane déposée, lien de paiement, état. Les factures sont créées par Pennylane.';

-- Un seul paiement d'emplacement et un seul paiement d'options en cours par exposant
create unique index paiements_un_emplacement on public.paiements (exposant_id) where objet = 'emplacement' and statut <> 'annule';
create unique index paiements_un_options     on public.paiements (exposant_id) where objet = 'options' and statut <> 'annule';
create index paiements_statut on public.paiements (statut, cree_le);

alter table public.paiements enable row level security;
revoke all on public.paiements from public, anon, authenticated;
grant select, insert, update, delete on public.paiements to authenticated;

create policy paiements_admin_complet on public.paiements for all to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());

-- Avant écriture : auteur et dates posés par la base, facture rangée dans le dossier de l'exposant
create or replace function prive.paiements_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := coalesce(public.email_connecte(), 'claude');
begin
  if tg_op = 'INSERT' then
    new.autorise_le := now();
    new.autorise_par := v_qui;
    new.cree_le := now();
  else
    new.exposant_id := old.exposant_id;
    new.objet := old.objet;
    new.autorise_le := old.autorise_le;
    new.autorise_par := old.autorise_par;
    new.cree_le := old.cree_le;
  end if;
  new.libelle := nullif(btrim(new.libelle), '');
  new.facture_numero := nullif(btrim(new.facture_numero), '');
  new.lien_paiement := nullif(btrim(new.lien_paiement), '');
  if new.facture_chemin is not null and split_part(new.facture_chemin, '/', 1) <> new.exposant_id::text then
    raise exception 'La facture doit être rangée dans le dossier de cet exposant.';
  end if;
  if new.facture_chemin is not null and (split_part(new.facture_chemin, '/', 2) <> 'facture' or split_part(new.facture_chemin, '/', 3) = '' or split_part(new.facture_chemin, '/', 4) <> '') then
    raise exception 'Chemin de facture invalide.';
  end if;
  if new.statut = 'a_regler' and new.facture_chemin is null and new.lien_paiement is null then
    raise exception 'Déposez la facture ou collez le lien de paiement avant de la passer « à régler ».';
  end if;
  if new.statut = 'a_regler' and (tg_op = 'INSERT' or old.statut is distinct from 'a_regler') then
    new.envoye_le := coalesce(new.envoye_le, now());
  end if;
  if new.statut = 'paye' and (tg_op = 'INSERT' or old.statut is distinct from 'paye') then
    new.paye_le := now();
    new.paye_par := v_qui;
  elsif new.statut <> 'paye' and new.statut <> 'rembourse' then
    new.paye_le := null;
    new.paye_par := null;
    new.moyen := null;
  end if;
  if new.statut = 'rembourse' and (tg_op = 'INSERT' or old.statut is distinct from 'rembourse') then
    new.rembourse_le := now();
  elsif new.statut <> 'rembourse' then
    new.rembourse_le := null;
  end if;
  new.maj_le := now();
  return new;
end;
$$;
revoke all on function prive.paiements_avant() from public, anon, authenticated;

create trigger paiements_avant before insert or update on public.paiements
  for each row execute function prive.paiements_avant();

-- Après écriture : l'état est reporté sur la fiche de l'exposant (la place se confirme toute seule)
create or replace function prive.paiements_reporter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      public.paiements := case when tg_op = 'DELETE' then old else new end;
  v_etat text;
begin
  if r.objet not in ('emplacement', 'options') then
    return null;
  end if;
  v_etat := case when tg_op = 'DELETE' then 'a_faire'
                 when r.statut = 'paye' then 'payee'
                 when r.statut = 'a_regler' then 'envoyee'
                 else 'a_faire' end;
  if r.objet = 'emplacement' then
    update public.exposants set facture_ticket = v_etat where id = r.exposant_id and facture_ticket is distinct from v_etat;
  else
    update public.exposants set facture_options = v_etat where id = r.exposant_id and facture_options is distinct from v_etat;
  end if;
  return null;
end;
$$;
revoke all on function prive.paiements_reporter() from public, anon, authenticated;

create trigger paiements_reporter after insert or update or delete on public.paiements
  for each row execute function prive.paiements_reporter();

-- Factures PDF : l'exposant les lit (politique existante sur son dossier), ne peut ni les envoyer
-- (rubrique « facture » absente de la liste autorisée) ni les supprimer.
drop policy if exists "flore_exposant_supprime_dans_son_dossier" on storage.objects;
create policy "flore_exposant_supprime_dans_son_dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and (storage.foldername(name))[2] <> 'facture'
    and not public.fiche_verrouillee()
    and not public.document_valide(name)
  );

-- La fiche de l'exposant donne ses paiements (sans note interne ni auteur ; lien seulement tant que c'est à régler)
do $migration$
declare
  v_def text := pg_get_functiondef('prive.fiche_json(uuid)'::regprocedure);
  v_ancre text := $a$    'ressources', ($a$;
begin
  if position('''paiements''' in v_def) > 0 then
    return;
  end if;
  if position(v_ancre in v_def) = 0 then
    raise exception 'prive.fiche_json : ancre « ressources » introuvable';
  end if;
  v_def := replace(v_def, v_ancre, $n$    'paiements', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'objet', x.objet, 'libelle', x.libelle, 'montant_ht', x.montant_ht, 'tva', x.tva,
               'lignes', x.lignes, 'statut', x.statut, 'facture_numero', x.facture_numero, 'facture_chemin', x.facture_chemin,
               'lien_paiement', case when x.statut = 'a_regler' then x.lien_paiement end,
               'lien_expire_le', case when x.statut = 'a_regler' then x.lien_expire_le end,
               'moyen', x.moyen, 'envoye_le', x.envoye_le, 'paye_le', x.paye_le, 'rembourse_le', x.rembourse_le)
             order by x.cree_le), '[]'::jsonb)
        from public.paiements x where x.exposant_id = p_id and x.statut <> 'annule'),
$n$ || v_ancre);
  execute v_def;
end;
$migration$;

-- ======================================================================
-- 20261214080000_question_demontage.sql
-- ======================================================================
-- Démontage décidé par FLORE (13/12) : samedi 17/04 entre 22h et minuit, au feu vert une fois le dernier visiteur sorti ; jamais le dimanche.
-- La question 40 posée à Ainterexpo n'a pas encore de réponse : on la reformule pour demander une confirmation, plus une possibilité le 18/04.
do $$
begin
  perform set_config('flore.qui', 'claude', true);
  update public.questions_site
     set question = 'Démontage des exposants le 17/04 entre 22h et minuit, après la sortie du dernier visiteur (aucun démontage le 18/04) : c''est bon pour vous, et le hall est-il fermé à minuit ?',
         ce_qu_on_sait = 'Décidé par FLORE : démontage le samedi soir de 22h à minuit, au feu vert une fois le hall vidé du public. Pas de dimanche, donc pas de « majoration dimanche » (35 € au devis du 29/07). Permanence technique jusqu''à 1h le 17/04.'
   where num = 40 and reponse is null;
end $$;

-- ======================================================================
-- 20261214090000_options_masquees.sql
-- ======================================================================
-- Options exposant masquées en attendant le point avec Ainterexpo (13/12) : les exposants créent leur compte
-- et réservent d'abord ; chaque option est ensuite rendue visible d'un clic depuis l'onglet Ainterexpo du QG
-- (interrupteur « Visible par les exposants », qui écrit options_catalogue.actif, droits admin déjà en place).
--
-- 1. Une option masquée après coup reste enregistrable par l'exposant qui l'avait déjà choisie
--    (sinon il ne pourrait plus enregistrer « Mon stand ») ; une nouvelle option masquée est toujours refusée.
--    Au lieu de tout effacer puis tout réinsérer, on vérifie avant d'effacer ce qui n'est plus dans la liste.
-- 2. Toutes les options sont masquées ; les choix déjà faits (exposant_options) ne changent pas.
do $$
declare
  v_def text;
  v_suppr constant text := E'    delete from public.exposant_options where exposant_id = v_id;\n    for v_item in select value from jsonb_array_elements(v_liste) loop';
  v_cat   constant text := E'      select * into v_cat from public.options_catalogue c where c.code = v_code and c.actif;';
  v_fin   constant text := E'      on conflict (exposant_id, option_code) do update set quantite = excluded.quantite;\n    end loop;';
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  if position(v_suppr in v_def) = 0 or position(v_cat in v_def) = 0 or position(v_fin in v_def) = 0 then
    raise exception 'prive.dossier_enregistrer : bloc « options » introuvable (texte de la fonction inattendu).';
  end if;
  v_def := replace(v_def, v_suppr, E'    for v_item in select value from jsonb_array_elements(v_liste) loop');
  v_def := replace(v_def, v_cat,
    E'      select * into v_cat from public.options_catalogue c where c.code = v_code\n'
    || E'         and (c.actif or exists (select 1 from public.exposant_options o where o.exposant_id = v_id and o.option_code = c.code));');
  v_def := replace(v_def, v_fin,
    E'      on conflict (exposant_id, option_code) do update set quantite = excluded.quantite;\n    end loop;\n'
    || E'    delete from public.exposant_options o where o.exposant_id = v_id\n'
    || E'       and o.option_code not in (select x.value ->> ''code'' from jsonb_array_elements(v_liste) x where x.value ->> ''code'' is not null);');
  execute v_def;

  update public.options_catalogue set actif = false where actif;
end $$;

-- ======================================================================
-- 20261214100000_exposants_vus.sql
-- ======================================================================
-- QG · Nouveautés exposants (demande de Morgan du 13/12) : chaque membre de FLORE voit, par exposant, ce qui a bougé
-- depuis SA dernière visite de la fiche (le journal dit déjà ce que l'exposant a fait ; il manquait « vu par moi »).
-- Une ligne par personne et par exposant. Chacun ne lit et n'écrit que ses propres lignes, seulement s'il est de
-- l'équipe (admins). Rien pour anon. L'e-mail est toujours celui de la session, jamais celui envoyé par l'écran.
create table public.exposants_vus (
  email        text not null,
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  vu_le        timestamptz not null default now(),
  primary key (email, exposant_id)
);

create or replace function prive.exposants_vus_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := public.email_connecte();
  if new.email is null then
    raise exception 'Session requise.';
  end if;
  new.vu_le := now();
  return new;
end;
$$;
revoke execute on function prive.exposants_vus_avant() from public, anon, authenticated;

create trigger exposants_vus_avant before insert or update on public.exposants_vus
  for each row execute function prive.exposants_vus_avant();

alter table public.exposants_vus enable row level security;
create policy exposants_vus_les_miennes on public.exposants_vus for all to authenticated
  using (email = public.email_connecte() and public.est_admin())
  with check (email = public.email_connecte() and public.est_admin());

revoke all on public.exposants_vus from public, anon, authenticated;
grant select, insert, update, delete on public.exposants_vus to authenticated;

-- ======================================================================
-- 20261214110000_url_publique.sql
-- ======================================================================
-- Adresse publique définitive de la fiche exposant (demande de Morgan du 13/12) :
-- flore-festival.fr/nos-exposants/<url_publique>/, tirée du nom affiché, fixée à la PREMIÈRE mise en ligne
-- et jamais recalculée ensuite (QR codes, liens partagés, référencement). Avant la mise en ligne, l'espace exposant
-- montre l'adresse prévue et fait confirmer le nom (saisi deux fois). Seul un admin complet peut la changer,
-- en connaissance de cause. Unique : en cas de doublon, la ville puis un numéro sont ajoutés.
alter table public.exposants add column if not exists url_publique text unique
  check (url_publique is null or (url_publique ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(url_publique) <= 80));

create or replace function prive.url_depuis_nom(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(
           translate(replace(replace(lower(coalesce(p, '')), 'œ', 'oe'), 'æ', 'ae'),
                     'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
           '[^a-z0-9]+', '-', 'g'), '-'), 70)
$$;
revoke execute on function prive.url_depuis_nom(text) from public, anon, authenticated;

create or replace function prive.url_unique(p_id uuid, p_nom text, p_ville text, p_secours text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_base text := nullif(btrim(prive.url_depuis_nom(p_nom), '-'), '');
  v_url  text;
  i      int := 2;
begin
  v_base := coalesce(v_base, p_secours);
  v_url := v_base;
  if exists (select 1 from public.exposants x where x.url_publique = v_url and x.id <> p_id) then
    v_url := btrim(left(v_base || '-' || prive.url_depuis_nom(p_ville), 76), '-');
  end if;
  while exists (select 1 from public.exposants x where x.url_publique = v_url and x.id <> p_id) loop
    v_url := left(v_base, 74) || '-' || i;
    i := i + 1;
  end loop;
  return v_url;
end;
$$;
revoke execute on function prive.url_unique(uuid, text, text, text) from public, anon, authenticated;

create or replace function prive.exposants_url_publique()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.url_publique is not null and new.url_publique is distinct from old.url_publique
     and not public.est_admin_complet() then
    raise exception 'L''adresse publique de la fiche est définitive.';
  end if;
  if new.url_publique is null and new.fiche_site_active and not coalesce(new.fiche_test, false) then
    new.url_publique := prive.url_unique(new.id, coalesce(new.fiche_publique ->> 'nom', new.nom_affiche), new.ville, new.slug);
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_url_publique() from public, anon, authenticated;

create trigger exposants_url_publique before insert or update on public.exposants
  for each row execute function prive.exposants_url_publique();

-- Fiches déjà en ligne : leur adresse actuelle (celle que le site sert déjà) devient définitive
do $$
declare r record;
begin
  for r in select id, nom_affiche, ville, slug, fiche_publique from public.exposants
            where fiche_site_active and url_publique is null and not coalesce(fiche_test, false) order by fiche_publique_le nulls last loop
    update public.exposants set url_publique = prive.url_unique(r.id, coalesce(r.fiche_publique ->> 'nom', r.nom_affiche), r.ville, r.slug) where id = r.id;
  end loop;
end $$;

-- ======================================================================
-- 20261214120000_code_promo_weezevent.sql
-- ======================================================================
-- FLORE 2027 · Espace exposant · Code promo : choisi dans le QG, puis créé dans Weezevent
-- Le comité choisit le code sur le Dashboard, le crée dans Weezevent en suivant la fiche « À saisir dans Weezevent »,
-- puis coche « Créé dans Weezevent ». Tant que ce n'est pas coché, l'exposant ne voit pas le code (il ne marcherait pas).
-- Changer le code remet la case à zéro : le nouveau code doit être recréé dans Weezevent.

alter table public.exposants
  add column code_promo_cree_le timestamptz;

comment on column public.exposants.code_promo_cree_le is
  'Date à laquelle FLORE a créé le code promo dans Weezevent. Vide : code choisi mais pas encore utilisable, invisible pour l''exposant.';

-- Ceux qui existent déjà ont été créés dans Weezevent avant d'être recopiés dans le QG
update public.exposants set code_promo_cree_le = now() where code_promo is not null;

create or replace function prive.exposants_code_promo_cree()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.code_promo_cree_le is distinct from old.code_promo_cree_le
     and public.email_connecte() is not null
     and not public.peut_modifier_exposant(new.id) then
    raise exception 'Le code promo est géré par l''équipe FLORE.' using errcode = '42501';
  end if;
  if new.code_promo is null then
    new.code_promo_cree_le := null;
  elsif tg_op = 'UPDATE' and new.code_promo is distinct from old.code_promo
        and new.code_promo_cree_le is not distinct from old.code_promo_cree_le then
    new.code_promo_cree_le := null;
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_code_promo_cree() from public, anon, authenticated;

-- Après la normalisation du code (déclencheur exposants_code_promo, ordre alphabétique)
create trigger exposants_code_promo_cree before insert or update of code_promo, code_promo_cree_le on public.exposants
  for each row execute function prive.exposants_code_promo_cree();

-- L'exposant ne reçoit le code et sa note qu'une fois le code créé dans Weezevent
do $$
declare
  v_def text := pg_get_functiondef('prive.fiche_json(uuid)'::regprocedure);
  v_nouv text;
begin
  v_nouv := replace(v_def, $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par',$a$,
    $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par'
        - (case when e.code_promo_cree_le is null then array['code_promo', 'code_promo_note'] else array[]::text[] end),$a$);
  if v_nouv = v_def then
    raise exception 'prive.fiche_json : texte attendu introuvable, migration à revoir';
  end if;
  execute v_nouv;
end;
$$;

-- ======================================================================
-- 20261214130000_club_influence.sql
-- ======================================================================
-- FLORE 2027 · Club Influence, lot 1 : candidatures et décision (demande de Morgan du 13/12/2026)
-- FLORE est une association : elle ne paie pas les créatrices et créateurs de contenu, elle les invite et les met en lien
-- avec les marques. Le programme s'appelait « Club FLORE » sur le site (formulaire par e-mail) ; il devient « Club
-- Influence », avec ses candidatures en base et un onglet du Dashboard pour accepter ou refuser.
--
--   club_membres                  identité, pseudo, réseaux (lien et abonnés par réseau), part d'audience en France,
--                                 lien au sans gluten ou au sans lactose, contenu, envies, statut (candidat, en attente,
--                                 accepté, refusé, retiré), notes de FLORE, consentement daté, source (Dashboard, candidature)
--   club_candidater(...)          candidature publique (page /club-influence/ du site) : exécutable par anon seulement
--                                 quand Morgan ouvre les candidatures (parametres.club_candidatures_ouvertes, faux par
--                                 défaut). Mêmes protections que la candidature bénévole : champs contrôlés, champ piège,
--                                 plafond, adresse déjà connue sans le dire. Aucun e-mail n'est envoyé.
--   club_decider(id, statut)      rubrique club en écriture ; date et auteur posés par la base
--   club_coordonnees()            e-mail et téléphone : rubrique club en écriture seulement (la lecture ne les voit pas)
--
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.
-- Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Rubrique « club » et interrupteur des candidatures
-- ===========================================================================
create or replace function droits.rubriques_qg()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
               'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo', 'presse',
               'comptable', 'club']
$$;

alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable', 'club'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable', 'club'));

alter table public.parametres add column club_candidatures_ouvertes boolean not null default false;
comment on column public.parametres.club_candidatures_ouvertes is
  'Candidatures publiques au Club Influence (club_candidater) : faux par défaut. Vrai : anon reçoit le droit d''appeler la fonction ; faux : il le perd. Réglé par l''admin complet.';

-- ===========================================================================
-- 2. Listes fermées
-- ===========================================================================
create or replace function droits.club_reseaux_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['instagram', 'tiktok', 'youtube', 'facebook', 'pinterest', 'blog', 'linkedin', 'twitch', 'autre']::text[] $$;

-- Lien au sans gluten ou au sans lactose (plusieurs réponses)
create or replace function droits.club_liens_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['coeliaque', 'sii', 'intolerance_gluten', 'intolerance_lactose', 'allergie', 'proche', 'choix']::text[] $$;

-- Ce que la personne aimerait faire avec FLORE
create or replace function droits.club_envies_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['jeu_concours', 'contenu', 'marques', 'code_promo']::text[] $$;

create or replace function droits.club_plafond()
returns integer language sql immutable set search_path = ''
as $$ select 2000 $$;

-- Réseaux : un tableau de 1 à 8 objets { reseau, lien (https), abonnes (entier) }, aucune autre clé
create or replace function droits.club_reseaux_ok(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  e jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 8 then return false; end if;
  for e in select x from jsonb_array_elements(p) x loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('reseau', 'lien', 'abonnes')) then return false; end if;
    if jsonb_typeof(e -> 'reseau') is distinct from 'string' or not ((e ->> 'reseau') = any (droits.club_reseaux_liste())) then
      return false;
    end if;
    if jsonb_typeof(e -> 'lien') is distinct from 'string' or (e ->> 'lien') !~ '^https://[^\s<>"''`\\]+$'
       or char_length(e ->> 'lien') not between 12 and 300 then
      return false;
    end if;
    if e ? 'abonnes' and jsonb_typeof(e -> 'abonnes') <> 'null' then
      if jsonb_typeof(e -> 'abonnes') <> 'number' then return false; end if;
      if (e ->> 'abonnes')::numeric <> trunc((e ->> 'abonnes')::numeric)
         or (e ->> 'abonnes')::numeric not between 0 and 1000000000 then
        return false;
      end if;
    end if;
  end loop;
  return true;
end;
$$;

-- ===========================================================================
-- 3. La table
-- ===========================================================================
create table public.club_membres (
  id               uuid primary key default gen_random_uuid(),
  statut           text not null default 'candidat' check (statut in ('candidat', 'en_attente', 'accepte', 'refuse', 'retire')),
  statut_le        timestamptz,
  statut_par       text check (char_length(statut_par) <= 200),
  prenom           text not null check (char_length(btrim(prenom)) between 1 and 80),
  nom              text not null check (char_length(btrim(nom)) between 1 and 80),
  pseudo           text not null check (char_length(btrim(pseudo)) between 1 and 80 and pseudo !~ '[<>]'),
  email            text not null unique check (char_length(email) <= 300),
  telephone        text check (char_length(telephone) <= 30),
  ville            text check (char_length(ville) <= 80 and ville !~ '[<>]'),
  reseaux          jsonb not null check (droits.club_reseaux_ok(reseaux)),
  reseau_principal text check (reseau_principal = any (droits.club_reseaux_liste())),
  abonnes_max      integer not null default 0,
  audience_france  smallint check (audience_france between 0 and 100),
  liens            text[] not null default '{}' check (liens <@ droits.club_liens_liste()),
  envies           text[] not null default '{}' check (envies <@ droits.club_envies_liste()),
  contenu          text check (char_length(contenu) <= 2000 and contenu !~ '[<>]'),
  message          text check (char_length(message) <= 1000 and message !~ '[<>]'),
  notes            text check (char_length(notes) <= 4000),
  consentement_le  timestamptz,
  source           text not null default 'qg' check (source in ('qg', 'candidature')),
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now(),
  maj_par          text
);
create index club_membres_tri on public.club_membres (statut, cree_le desc);

-- Contrôles : le statut ne change que par club_decider ; la source, le consentement et la date de création ne bougent
-- pas ; le plus grand nombre d'abonnés est recalculé depuis les réseaux ; auteur et date de modification posés ici.
create or replace function droits.club_membres_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.club_candidature', true), '') <> 'oui' then
      new.source := 'qg';
      new.statut := 'candidat';
      new.consentement_le := null;
    end if;
    new.statut_le := null;
    new.statut_par := null;
    new.cree_le := now();
  else
    if (new.statut, new.statut_le, new.statut_par) is distinct from (old.statut, old.statut_le, old.statut_par)
       and coalesce(current_setting('flore.club_decider', true), '') <> 'oui' then
      raise exception 'Le statut se change par Accepter ou Refuser.' using errcode = '42501';
    end if;
    new.source := old.source;
    new.consentement_le := old.consentement_le;
    new.cree_le := old.cree_le;
  end if;
  new.email := lower(btrim(new.email));
  new.pseudo := regexp_replace(btrim(new.pseudo), '^@+', '');
  select coalesce(max((e ->> 'abonnes')::numeric), 0)::integer into new.abonnes_max
    from jsonb_array_elements(new.reseaux) e where jsonb_typeof(e -> 'abonnes') = 'number';
  if new.reseau_principal is null then
    select e ->> 'reseau' into new.reseau_principal
      from jsonb_array_elements(new.reseaux) e
     order by case when jsonb_typeof(e -> 'abonnes') = 'number' then (e ->> 'abonnes')::numeric else -1 end desc limit 1;
  end if;
  new.maj_le := now();
  new.maj_par := v_qui;
  return new;
end;
$$;
create trigger club_membres_a_controler before insert or update on public.club_membres
  for each row execute function droits.club_membres_controler();

-- ===========================================================================
-- 4. Règles d'accès. Lecture : rubrique club, sans e-mail ni téléphone (colonnes non accordées). Écriture : rubrique
-- club en écriture. Suppression : admin complet.
-- ===========================================================================
alter table public.club_membres enable row level security;

create policy club_membres_lecture on public.club_membres for select to authenticated
  using ((select public.peut('club', 'lecture')) or (select public.est_admin_complet()));
create policy club_membres_ajout on public.club_membres for insert to authenticated
  with check ((select public.peut('club', 'ecriture')) or (select public.est_admin_complet()));
create policy club_membres_modif on public.club_membres for update to authenticated
  using ((select public.peut('club', 'ecriture')) or (select public.est_admin_complet()))
  with check ((select public.peut('club', 'ecriture')) or (select public.est_admin_complet()));
create policy club_membres_suppr on public.club_membres for delete to authenticated
  using ((select public.est_admin_complet()));

revoke all on public.club_membres from public, anon, authenticated;
grant select (id, statut, statut_le, statut_par, prenom, nom, pseudo, ville, reseaux, reseau_principal, abonnes_max,
              audience_france, liens, envies, contenu, message, notes, consentement_le, source, cree_le, maj_le, maj_par)
  on public.club_membres to authenticated;
grant insert (prenom, nom, pseudo, email, telephone, ville, reseaux, reseau_principal, audience_france, liens, envies,
              contenu, message, notes)
  on public.club_membres to authenticated;
grant update (prenom, nom, pseudo, email, telephone, ville, reseaux, reseau_principal, audience_france, liens, envies,
              contenu, message, notes)
  on public.club_membres to authenticated;
grant delete on public.club_membres to authenticated;
grant all on public.club_membres to service_role;

-- ===========================================================================
-- 5. Interrupteur : ouvrir ou fermer donne ou retire à anon le droit d'appeler club_candidater
-- ===========================================================================
create or replace function droits.club_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.club_candidatures_ouvertes then
    grant execute on function public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text) to anon;
  else
    revoke execute on function public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text) from anon;
  end if;
  return null;
end;
$$;

-- ===========================================================================
-- 6. Fonctions
-- ===========================================================================
-- Candidature publique. Erreurs de saisie : code 22023 (message lisible). Fermées : « Les candidatures ouvriront
-- bientôt. » Champ piège rempli, plafond atteint ou adresse déjà connue : même réponse que le succès, rien d'enregistré.
create or replace function public.club_candidater(
  p_prenom          text,
  p_nom             text,
  p_pseudo          text,
  p_email           text,
  p_telephone       text,
  p_ville           text,
  p_reseaux         jsonb,
  p_reseau_principal text,
  p_audience_france integer,
  p_liens           text[],
  p_contenu         text,
  p_envies          text[],
  p_message         text,
  p_consentement    boolean,
  p_piege           text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merci  constant jsonb := jsonb_build_object('ok', true, 'message', 'Merci, ta candidature est bien enregistrée.');
  v_prenom text := btrim(coalesce(p_prenom, ''));
  v_nom    text := btrim(coalesce(p_nom, ''));
  v_pseudo text := regexp_replace(btrim(coalesce(p_pseudo, '')), '^@+', '');
  v_email  text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_tel    text := nullif(btrim(coalesce(p_telephone, '')), '');
  v_ville  text := nullif(btrim(coalesce(p_ville, '')), '');
  v_cont   text := nullif(btrim(coalesce(p_contenu, '')), '');
  v_mot    text := nullif(btrim(coalesce(p_message, '')), '');
  v_invisibles constant text := '[\u0080-\u009F­͏؜ᅟᅠ឴឵᠋-᠎​-‏ -‮'
                               || '⁠-⁯⠀ㅤ︀-️﻿ﾠ￹-￻\U0001D173-\U0001D17A\U000E0000-\U000E007F]';
begin
  if not coalesce((select p.club_candidatures_ouvertes from public.parametres p limit 1), false) then
    raise exception 'Les candidatures ouvriront bientôt.';
  end if;
  if nullif(btrim(coalesce(p_piege, '')), '') is not null then
    return v_merci;
  end if;

  if v_prenom = '' then raise exception 'Indique ton prénom.' using errcode = '22023'; end if;
  if char_length(v_prenom) > 80 or v_prenom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_prenom ~ v_invisibles then
    raise exception 'Vérifie ton prénom.' using errcode = '22023';
  end if;
  if v_nom = '' then raise exception 'Indique ton nom.' using errcode = '22023'; end if;
  if char_length(v_nom) > 80 or v_nom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_nom ~ v_invisibles then
    raise exception 'Vérifie ton nom.' using errcode = '22023';
  end if;
  if v_pseudo = '' then raise exception 'Indique ton pseudo.' using errcode = '22023'; end if;
  if char_length(v_pseudo) > 80 or v_pseudo ~ '[<>/\\{}"&`\x01-\x1f\x7f]' or v_pseudo ~ v_invisibles then
    raise exception 'Vérifie ton pseudo.' using errcode = '22023';
  end if;
  if v_email is null then raise exception 'Indique une adresse e-mail valide.' using errcode = '22023'; end if;
  if v_tel is not null and (v_tel !~ '^[0-9 +().-]{9,30}$' or char_length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 9) then
    raise exception 'Indique un numéro de téléphone valide.' using errcode = '22023';
  end if;
  if char_length(v_ville) > 80 or v_ville ~ '[<>@/\\{}:;="&\x01-\x1f\x7f]' or v_ville ~ v_invisibles then
    raise exception 'Vérifie ta ville.' using errcode = '22023';
  end if;
  if not droits.club_reseaux_ok(p_reseaux) then
    raise exception 'Ajoute au moins un réseau avec un lien qui commence par https://.' using errcode = '22023';
  end if;
  if p_reseau_principal is not null and not (p_reseau_principal = any (droits.club_reseaux_liste())) then
    raise exception 'Réseau inconnu.' using errcode = '22023';
  end if;
  if p_audience_france is not null and p_audience_france not between 0 and 100 then
    raise exception 'La part de ton audience en France va de 0 à 100 %%.' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_liens, '{}')) > 10 or not (coalesce(p_liens, '{}') <@ droits.club_liens_liste()) then
    raise exception 'Réponse inconnue.' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_envies, '{}')) > 10 or not (coalesce(p_envies, '{}') <@ droits.club_envies_liste()) then
    raise exception 'Réponse inconnue.' using errcode = '22023';
  end if;
  if v_cont is null then raise exception 'Parle-nous de ton contenu.' using errcode = '22023'; end if;
  if char_length(v_cont) > 2000 then raise exception 'Ton contenu : 2 000 caractères au plus.' using errcode = '22023'; end if;
  if char_length(v_mot) > 1000 then raise exception 'Ton message : 1 000 caractères au plus.' using errcode = '22023'; end if;
  if v_cont ~ '[<>]' or v_mot ~ '[<>]' then
    raise exception 'Le texte ne peut pas contenir les signes < et >.' using errcode = '22023';
  end if;
  v_cont := nullif(btrim(regexp_replace(v_cont, '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
  v_mot := nullif(btrim(regexp_replace(v_mot, '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
  if p_consentement is not true then
    raise exception 'Ton accord est nécessaire pour enregistrer ta candidature.' using errcode = '22023';
  end if;

  if (select count(*) from public.club_membres x where x.source = 'candidature') >= droits.club_plafond() then
    return v_merci;
  end if;

  -- Adresse déjà connue : même travail, puis le contrôle d'unicité annule tout (même réponse, rien ne dit qu'elle existe)
  perform set_config('flore.qui', 'candidature', true);
  perform set_config('flore.club_candidature', 'oui', true);
  begin
    insert into public.club_membres (prenom, nom, pseudo, email, telephone, ville, reseaux, reseau_principal, audience_france,
                                     liens, envies, contenu, message, consentement_le, source)
    values (v_prenom, v_nom, v_pseudo, v_email, v_tel, v_ville, p_reseaux, p_reseau_principal, p_audience_france::smallint,
            coalesce(p_liens, '{}'), coalesce(p_envies, '{}'), v_cont, v_mot, now(), 'candidature');
  exception when unique_violation then
    null;
  end;
  perform set_config('flore.club_candidature', '', true);
  return v_merci;
end;
$$;

-- Accepter, mettre en attente, refuser, retirer (ou revenir à « candidat »)
create or replace function public.club_decider(p_id uuid, p_statut text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text;
  v_m   public.club_membres;
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_statut is null or p_statut not in ('candidat', 'en_attente', 'accepte', 'refuse', 'retire') then
    raise exception 'Statut inconnu : candidat, en_attente, accepte, refuse ou retire.' using errcode = '22023';
  end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.club_decider', 'oui', true);
  update public.club_membres
     set statut = p_statut, statut_le = now(), statut_par = v_qui
   where id = p_id
  returning * into v_m;
  perform set_config('flore.club_decider', '', true);
  if v_m.id is null then raise exception 'Membre introuvable.'; end if;
  return jsonb_build_object('id', v_m.id, 'statut', v_m.statut, 'statut_le', v_m.statut_le, 'statut_par', v_m.statut_par);
end;
$$;

-- E-mail et téléphone : rubrique club en écriture seulement
create or replace function public.club_coordonnees()
returns table (id uuid, email text, telephone text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return query select m.id, m.email, m.telephone from public.club_membres m;
end;
$$;

create trigger parametres_club_interrupteur after update of club_candidatures_ouvertes on public.parametres
  for each row when (old.club_candidatures_ouvertes is distinct from new.club_candidatures_ouvertes)
  execute function droits.club_interrupteur();

-- ===========================================================================
-- 7. Droits explicites. anon : seulement club_candidater, et seulement candidatures ouvertes (droits.club_interrupteur).
-- ===========================================================================
revoke execute on function
  droits.club_reseaux_liste(), droits.club_liens_liste(), droits.club_envies_liste(), droits.club_plafond(),
  droits.club_reseaux_ok(jsonb), droits.club_membres_controler(), droits.club_interrupteur(),
  public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text),
  public.club_decider(uuid, text), public.club_coordonnees()
  from public, anon;
revoke execute on function droits.club_interrupteur() from authenticated;
grant execute on function droits.club_reseaux_liste(), droits.club_liens_liste(), droits.club_envies_liste(),
  droits.club_plafond(), droits.club_reseaux_ok(jsonb), droits.club_membres_controler() to authenticated;
grant execute on function
  public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text),
  public.club_decider(uuid, text), public.club_coordonnees()
  to authenticated;

-- ======================================================================
-- 20261214140000_portail_presse.sql
-- ======================================================================
-- FLORE 2027 · Portail presse public, lot 1 (demande de Morgan du 11/12/2026 : « un lien pour les journalistes qui
-- créent leur profil complet, demandent leur accréditation, posent leurs questions ou demandent une interview »).
--
--   presse_demandes            une demande venue de la page /presse/ du site : qui (identité, média, fonction), quoi
--                              (accréditation, interview, question, visuels), le sujet, l'échéance, les accompagnants
--                              (photographe, cadreur) ; statut nouvelle, acceptée, refusée, traitée
--   presse_demander(...)       exécutable par anon seulement quand Morgan ouvre le portail (parametres.presse_portail_ouvert,
--                              faux par défaut) ; mêmes protections que les candidatures bénévoles et Club Influence.
--   presse_demande_decider()   rubrique presse en écriture. Accepter range tout d'un coup : le média dans le fichier presse
--                              (retrouvé par son nom ou créé), l'échange daté dans son historique, et pour une accréditation
--                              l'invitation « média » (le journaliste et ses accompagnants), pointée à l'accueil le jour J.
--
-- Aucun e-mail n'est envoyé. Personne n'a accès tant que Morgan ne l'a pas ajouté dans l'onglet Accès.
-- Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Interrupteur et listes
-- ===========================================================================
alter table public.parametres add column presse_portail_ouvert boolean not null default false;
comment on column public.parametres.presse_portail_ouvert is
  'Portail presse public (presse_demander) : faux par défaut. Vrai : anon reçoit le droit d''appeler la fonction ; faux : il le perd. Réglé par l''admin complet.';

create or replace function droits.presse_objets_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['accreditation', 'interview', 'question', 'visuels']::text[] $$;

create or replace function droits.presse_fonctions_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['journaliste', 'redaction_chef', 'photographe', 'cadreur', 'animateur', 'createur', 'pigiste', 'autre']::text[] $$;

create or replace function droits.presse_plafond()
returns integer language sql immutable set search_path = ''
as $$ select 2000 $$;

-- ===========================================================================
-- 2. La table
-- ===========================================================================
create table public.presse_demandes (
  id              uuid primary key default gen_random_uuid(),
  statut          text not null default 'nouvelle' check (statut in ('nouvelle', 'acceptee', 'refusee', 'traitee')),
  statut_le       timestamptz,
  statut_par      text check (char_length(statut_par) <= 200),
  prenom          text not null check (char_length(btrim(prenom)) between 1 and 80),
  nom             text not null check (char_length(btrim(nom)) between 1 and 80),
  email           text not null check (char_length(email) <= 300),
  telephone       text check (char_length(telephone) <= 30),
  media           text not null check (char_length(btrim(media)) between 1 and 120 and media !~ '[<>]'),
  type_media      text check (type_media in ('tele', 'radio', 'presse_ecrite', 'magazine', 'web', 'agence', 'createur')),
  fonction        text check (fonction = any (droits.presse_fonctions_liste())),
  objets          text[] not null check (cardinality(objets) between 1 and 4 and objets <@ droits.presse_objets_liste()),
  sujet           text not null check (char_length(btrim(sujet)) between 1 and 2000 and sujet !~ '[<>]'),
  interview_avec  text check (char_length(interview_avec) <= 300 and interview_avec !~ '[<>]'),
  echeance        date,
  accompagnants   smallint not null default 0 check (accompagnants between 0 and 3),
  media_id        uuid references public.presse_medias (id) on delete set null,
  invite_id       uuid references public.invites (id) on delete set null,
  reponse_note    text check (char_length(reponse_note) <= 2000),
  consentement_le timestamptz,
  source          text not null default 'site' check (source in ('site', 'qg')),
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now(),
  maj_par         text
);
create index presse_demandes_tri on public.presse_demandes (statut, cree_le desc);

-- Le statut, les liens (média, invitation) et la source ne changent que par presse_demande_decider ou presse_demander
create or replace function droits.presse_demandes_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.presse_portail', true), '') <> 'oui' then
      new.source := 'qg'; new.consentement_le := null;
    end if;
    new.statut := 'nouvelle'; new.statut_le := null; new.statut_par := null; new.media_id := null; new.invite_id := null;
    new.cree_le := now();
  elsif coalesce(current_setting('flore.presse_decider', true), '') <> 'oui' then
    if (new.statut, new.statut_le, new.statut_par, new.media_id, new.invite_id)
       is distinct from (old.statut, old.statut_le, old.statut_par, old.media_id, old.invite_id) then
      raise exception 'La décision se prend par Accepter ou Refuser.' using errcode = '42501';
    end if;
    new.source := old.source; new.consentement_le := old.consentement_le; new.cree_le := old.cree_le;
  end if;
  new.email := lower(btrim(new.email));
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger presse_demandes_a_controler before insert or update on public.presse_demandes
  for each row execute function droits.presse_demandes_controler();

alter table public.presse_demandes enable row level security;
create policy presse_demandes_lecture on public.presse_demandes for select to authenticated
  using ((select public.peut('presse', 'lecture')) or (select public.est_admin_complet()));
create policy presse_demandes_modif on public.presse_demandes for update to authenticated
  using ((select public.peut('presse', 'ecriture')) or (select public.est_admin_complet()))
  with check ((select public.peut('presse', 'ecriture')) or (select public.est_admin_complet()));
create policy presse_demandes_suppr on public.presse_demandes for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.presse_demandes from public, anon, authenticated;
grant select, delete on public.presse_demandes to authenticated;
grant update (reponse_note) on public.presse_demandes to authenticated;
grant all on public.presse_demandes to service_role;

-- ===========================================================================
-- 3. Interrupteur
-- ===========================================================================
create or replace function droits.presse_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.presse_portail_ouvert then
    grant execute on function public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text) to anon;
  else
    revoke execute on function public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text) from anon;
  end if;
  return null;
end;
$$;

-- ===========================================================================
-- 4. Demande publique
-- ===========================================================================
create or replace function public.presse_demander(
  p_prenom         text,
  p_nom            text,
  p_email          text,
  p_telephone      text,
  p_media          text,
  p_type_media     text,
  p_fonction       text,
  p_objets         text[],
  p_sujet          text,
  p_interview_avec text,
  p_echeance       date,
  p_accompagnants  integer,
  p_consentement   boolean,
  p_piege          text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merci  constant jsonb := jsonb_build_object('ok', true, 'message', 'Merci, votre demande est bien enregistrée.');
  v_prenom text := btrim(coalesce(p_prenom, ''));
  v_nom    text := btrim(coalesce(p_nom, ''));
  v_email  text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_tel    text := nullif(btrim(coalesce(p_telephone, '')), '');
  v_media  text := btrim(coalesce(p_media, ''));
  v_sujet  text := nullif(btrim(coalesce(p_sujet, '')), '');
  v_avec   text := nullif(btrim(coalesce(p_interview_avec, '')), '');
  v_invisibles constant text := '[\u0080-\u009F­͏؜ᅟᅠ឴឵᠋-᠎​-‏ -‮'
                               || '⁠-⁯⠀ㅤ︀-️﻿ﾠ￹-￻\U0001D173-\U0001D17A\U000E0000-\U000E007F]';
begin
  if not coalesce((select p.presse_portail_ouvert from public.parametres p limit 1), false) then
    raise exception 'Le portail presse ouvrira bientôt.';
  end if;
  if nullif(btrim(coalesce(p_piege, '')), '') is not null then return v_merci; end if;

  if v_prenom = '' or char_length(v_prenom) > 80 or v_prenom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_prenom ~ v_invisibles then
    raise exception 'Vérifiez votre prénom.' using errcode = '22023';
  end if;
  if v_nom = '' or char_length(v_nom) > 80 or v_nom ~ '[<>@/\\{}:;=0-9"&\x01-\x1f\x7f]' or v_nom ~ v_invisibles then
    raise exception 'Vérifiez votre nom.' using errcode = '22023';
  end if;
  if v_email is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  if v_tel is not null and (v_tel !~ '^[0-9 +().-]{9,30}$' or char_length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 9) then
    raise exception 'Indiquez un numéro de téléphone valide.' using errcode = '22023';
  end if;
  if v_media = '' or char_length(v_media) > 120 or v_media ~ '[<>\\{}"\x01-\x1f\x7f]' or v_media ~ v_invisibles then
    raise exception 'Indiquez votre média.' using errcode = '22023';
  end if;
  if p_type_media is not null and p_type_media not in ('tele', 'radio', 'presse_ecrite', 'magazine', 'web', 'agence', 'createur') then
    raise exception 'Type de média inconnu.' using errcode = '22023';
  end if;
  if p_fonction is not null and not (p_fonction = any (droits.presse_fonctions_liste())) then
    raise exception 'Fonction inconnue.' using errcode = '22023';
  end if;
  if p_objets is null or cardinality(p_objets) = 0 then
    raise exception 'Choisissez votre demande : accréditation, interview, question ou visuels.' using errcode = '22023';
  end if;
  if cardinality(p_objets) > 4 or not (p_objets <@ droits.presse_objets_liste()) then
    raise exception 'Demande inconnue.' using errcode = '22023';
  end if;
  if v_sujet is null then raise exception 'Précisez votre sujet ou votre question.' using errcode = '22023'; end if;
  if char_length(v_sujet) > 2000 or char_length(v_avec) > 300 then raise exception 'Texte trop long.' using errcode = '22023'; end if;
  if v_sujet ~ '[<>]' or v_avec ~ '[<>]' then raise exception 'Le texte ne peut pas contenir les signes < et >.' using errcode = '22023'; end if;
  v_sujet := nullif(btrim(regexp_replace(v_sujet, '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
  if p_echeance is not null and (p_echeance < current_date or p_echeance > date '2027-12-31') then
    raise exception 'Vérifiez la date de votre échéance.' using errcode = '22023';
  end if;
  if coalesce(p_accompagnants, 0) not between 0 and 3 then
    raise exception 'Trois accompagnants au plus.' using errcode = '22023';
  end if;
  if p_consentement is not true then
    raise exception 'Votre accord est nécessaire pour enregistrer votre demande.' using errcode = '22023';
  end if;
  if (select count(*) from public.presse_demandes x where x.source = 'site') >= droits.presse_plafond() then
    return v_merci;
  end if;

  perform set_config('flore.qui', 'portail presse', true);
  perform set_config('flore.presse_portail', 'oui', true);
  insert into public.presse_demandes (prenom, nom, email, telephone, media, type_media, fonction, objets, sujet, interview_avec,
                                      echeance, accompagnants, consentement_le, source)
  values (v_prenom, v_nom, v_email, v_tel, v_media, p_type_media, p_fonction, p_objets, v_sujet, v_avec,
          p_echeance, coalesce(p_accompagnants, 0)::smallint, now(), 'site');
  perform set_config('flore.presse_portail', '', true);
  return v_merci;
end;
$$;

-- ===========================================================================
-- 5. Décider : accepter range le média, l'échange et l'invitation d'un coup
-- ===========================================================================
create or replace function public.presse_demande_decider(p_id uuid, p_statut text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text;
  v_d     public.presse_demandes;
  v_media uuid;
  v_inv   uuid;
  v_cree  boolean := false;
  v_lib   text;
begin
  if not (public.peut('presse', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_statut is null or p_statut not in ('nouvelle', 'acceptee', 'refusee', 'traitee') then
    raise exception 'Statut inconnu : nouvelle, acceptee, refusee ou traitee.' using errcode = '22023';
  end if;
  if char_length(p_note) > 2000 then raise exception 'Note trop longue.' using errcode = '22023'; end if;
  select * into v_d from public.presse_demandes where id = p_id for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  v_media := v_d.media_id; v_inv := v_d.invite_id;

  if p_statut = 'acceptee' then
    -- Le média : retrouvé par son nom, sinon créé, avec le contact de la demande
    if v_media is null then
      select m.id into v_media from public.presse_medias m where lower(btrim(m.nom)) = lower(btrim(v_d.media)) order by m.cree_le limit 1;
      if v_media is null then
        insert into public.presse_medias (nom, type, portee, contact_nom, contact_role, email, telephone, statut, priorite, note)
        values (left(v_d.media, 120), coalesce(v_d.type_media, 'presse_ecrite'), 'regional', left(v_d.prenom || ' ' || v_d.nom, 120),
                case v_d.fonction when 'journaliste' then 'Journaliste' when 'redaction_chef' then 'Rédaction en chef'
                  when 'photographe' then 'Photographe' when 'cadreur' then 'Cadreur ou vidéaste' when 'animateur' then 'Animateur ou animatrice'
                  when 'createur' then 'Créateur de contenu' when 'pigiste' then 'Pigiste' else null end, v_d.email, v_d.telephone, 'en_discussion', 1, 'Venu par le portail presse du site.')
        returning id into v_media;
        v_cree := true;
      else
        update public.presse_medias
           set statut = case when statut in ('a_contacter', 'contacte', 'relance') then 'en_discussion' else statut end,
               contact_nom = coalesce(contact_nom, left(v_d.prenom || ' ' || v_d.nom, 120)),
               email = coalesce(email, v_d.email), telephone = coalesce(telephone, v_d.telephone)
         where id = v_media;
      end if;
      select string_agg(case o when 'accreditation' then 'accréditation' when 'interview' then 'interview'
                               when 'question' then 'question' else 'visuels' end, ', ')
        into v_lib from unnest(v_d.objets) o;
      insert into public.presse_echanges (media_id, le, canal, resume)
      values (v_media, current_date, 'autre',
              left('Demande du site acceptée (' || v_lib || ') de ' || v_d.prenom || ' ' || v_d.nom || ' : ' || v_d.sujet, 2000));
    end if;
    -- L'accréditation : une invitation « média » pour le journaliste et ses accompagnants
    if 'accreditation' = any (v_d.objets) and v_inv is null then
      insert into public.invites (nom, structure, type, places, confirme, note)
      values (left(v_d.prenom || ' ' || v_d.nom, 160), left(v_d.media, 200), 'media', 1 + v_d.accompagnants, true,
              'Accréditation presse (portail du site)' || case when v_d.accompagnants > 0 then ', avec ' || v_d.accompagnants || ' accompagnant' || case when v_d.accompagnants > 1 then 's' else '' end else '' end)
      returning id into v_inv;
    end if;
  end if;

  perform set_config('flore.presse_decider', 'oui', true);
  update public.presse_demandes
     set statut = p_statut, statut_le = now(), statut_par = v_qui, media_id = v_media, invite_id = v_inv,
         reponse_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), reponse_note)
   where id = p_id returning * into v_d;
  perform set_config('flore.presse_decider', '', true);
  return jsonb_build_object('id', v_d.id, 'statut', v_d.statut, 'statut_le', v_d.statut_le, 'media_id', v_d.media_id,
                            'media_cree', v_cree, 'invite_id', v_d.invite_id);
end;
$$;

create trigger parametres_presse_interrupteur after update of presse_portail_ouvert on public.parametres
  for each row when (old.presse_portail_ouvert is distinct from new.presse_portail_ouvert)
  execute function droits.presse_interrupteur();

-- ===========================================================================
-- 6. Droits explicites. anon : seulement presse_demander, et seulement portail ouvert.
-- ===========================================================================
revoke execute on function
  droits.presse_objets_liste(), droits.presse_fonctions_liste(), droits.presse_plafond(), droits.presse_demandes_controler(),
  droits.presse_interrupteur(),
  public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text),
  public.presse_demande_decider(uuid, text, text)
  from public, anon;
revoke execute on function droits.presse_interrupteur() from authenticated;
grant execute on function droits.presse_objets_liste(), droits.presse_fonctions_liste(), droits.presse_plafond(),
  droits.presse_demandes_controler() to authenticated;
grant execute on function
  public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text),
  public.presse_demande_decider(uuid, text, text)
  to authenticated;

-- ======================================================================
-- 20261214150000_pack_digital.sql
-- ======================================================================
-- FLORE 2027 · Pack Partenaire Digital à 1 000 € HT, automatisé (demande de Morgan du 13/12/2026 : « l'offre vitrine de
-- 1 000 euros facile à payer et à livrer »). Pour les marques absentes du festival : 1 post d'annonce dédié, 1 story
-- dédiée tous les 2 mois avec lien, la story à la une des partenaires, la page Partenaires avec lien, un jeu concours
-- de 2 invitations. Ni espace, ni affiche, ni plans.
--
--   partenaires_digital             la demande venue de la page /partenaires/ du site (marque, catégorie, facturation,
--                                   contact) et son avancement : nouvelle, acceptée, payée, refusée
--   partenaire_digital_demander()   exécutable par anon seulement quand Morgan ouvre l'offre (parametres.pack_digital_ouvert)
--   partenaire_digital_agir()       rubrique partenaires en écriture :
--     schar     Schär prévenu par écrit aujourd'hui (contrat Schär : une marque qui vend des aliments sans gluten sous son
--               nom peut être Digital après avoir prévenu Schär, 10 jours ouvrés) ;
--     accepter  crée le partenaire (palier digital, statut proposition, sans montant : le BP ne bouge pas encore).
--               Refusé pour une marque alimentaire sans gluten tant que Schär n'a pas été prévenu depuis 14 jours ;
--     lien      le lien de paiement de la facture Pennylane (créée dans Pennylane, jamais ici) ;
--     payee     le partenaire passe signé à 1 000 € HT (le BP suit par partenaires_vers_budget) et ses livrables sont
--               créés, datés jusqu'au festival ;
--     refuser, rouvrir.
-- Aucun e-mail n'est envoyé. Aucune donnée ici (dépôt public).

alter table public.parametres add column pack_digital_ouvert boolean not null default false;
comment on column public.parametres.pack_digital_ouvert is
  'Offre Partenaire Digital en ligne (partenaire_digital_demander) : faux par défaut. Vrai : anon reçoit le droit d''appeler la fonction.';

create or replace function droits.digital_categories_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['alimentaire_sg', 'alimentaire', 'boisson', 'sante', 'cosmetique', 'service', 'autre']::text[] $$;

create table public.partenaires_digital (
  id                uuid primary key default gen_random_uuid(),
  statut            text not null default 'nouvelle' check (statut in ('nouvelle', 'acceptee', 'payee', 'refusee')),
  statut_le         timestamptz,
  statut_par        text check (char_length(statut_par) <= 200),
  marque            text not null check (char_length(btrim(marque)) between 1 and 120 and marque !~ '[<>]'),
  site              text check (site ~ '^https://[^\s<>"]+$' and char_length(site) <= 300),
  instagram         text check (char_length(instagram) <= 120 and instagram !~ '[<>\s]'),
  categorie         text not null check (categorie = any (droits.digital_categories_liste())),
  raison_sociale    text not null check (char_length(btrim(raison_sociale)) between 1 and 160 and raison_sociale !~ '[<>]'),
  siret             text check (siret ~ '^[0-9]{14}$'),
  tva_intra         text check (tva_intra ~ '^[A-Z]{2}[0-9A-Z]{2,13}$'),
  adresse           text not null check (char_length(btrim(adresse)) between 5 and 300 and adresse !~ '[<>]'),
  prenom            text not null check (char_length(btrim(prenom)) between 1 and 80),
  nom               text not null check (char_length(btrim(nom)) between 1 and 80),
  fonction          text check (char_length(fonction) <= 120 and fonction !~ '[<>]'),
  email             text not null check (char_length(email) <= 300),
  telephone         text check (char_length(telephone) <= 30),
  message           text check (char_length(message) <= 1500 and message !~ '[<>]'),
  partenaire_id     uuid references public.partenaires (id) on delete set null,
  schar_prevenu_le  date,
  lien_paiement     text check (lien_paiement ~ '^https://[^\s<>"]+$' and char_length(lien_paiement) <= 500),
  paye_le           date,
  notes             text check (char_length(notes) <= 4000),
  consentement_le   timestamptz,
  source            text not null default 'site' check (source in ('site', 'qg')),
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now(),
  maj_par           text
);
create index partenaires_digital_tri on public.partenaires_digital (statut, cree_le desc);

-- Tout ce qui fait avancer la demande passe par partenaire_digital_agir ; l'écran ne modifie que les notes
create or replace function droits.partenaires_digital_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.digital_site', true), '') <> 'oui' then new.source := 'qg'; new.consentement_le := null; end if;
    new.statut := 'nouvelle'; new.statut_le := null; new.statut_par := null; new.partenaire_id := null;
    new.schar_prevenu_le := null; new.lien_paiement := null; new.paye_le := null; new.cree_le := now();
  elsif coalesce(current_setting('flore.digital_agir', true), '') <> 'oui' then
    if (new.statut, new.statut_le, new.statut_par, new.partenaire_id, new.schar_prevenu_le, new.lien_paiement, new.paye_le)
       is distinct from (old.statut, old.statut_le, old.statut_par, old.partenaire_id, old.schar_prevenu_le, old.lien_paiement, old.paye_le) then
      raise exception 'Cette étape se fait par les boutons de la demande.' using errcode = '42501';
    end if;
    new.source := old.source; new.consentement_le := old.consentement_le; new.cree_le := old.cree_le;
  end if;
  new.email := lower(btrim(new.email));
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger partenaires_digital_a_controler before insert or update on public.partenaires_digital
  for each row execute function droits.partenaires_digital_controler();

alter table public.partenaires_digital enable row level security;
create policy partenaires_digital_lecture on public.partenaires_digital for select to authenticated
  using ((select public.peut('partenaires', 'lecture')) or (select public.est_admin_complet()));
create policy partenaires_digital_modif on public.partenaires_digital for update to authenticated
  using ((select public.peut('partenaires', 'ecriture')) or (select public.est_admin_complet()))
  with check ((select public.peut('partenaires', 'ecriture')) or (select public.est_admin_complet()));
create policy partenaires_digital_suppr on public.partenaires_digital for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.partenaires_digital from public, anon, authenticated;
grant select, delete on public.partenaires_digital to authenticated;
grant update (notes) on public.partenaires_digital to authenticated;
grant all on public.partenaires_digital to service_role;

create or replace function droits.digital_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pack_digital_ouvert then
    grant execute on function public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) to anon;
  else
    revoke execute on function public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) from anon;
  end if;
  return null;
end;
$$;

-- Demande publique
create or replace function public.partenaire_digital_demander(
  p_marque text, p_site text, p_instagram text, p_categorie text, p_raison_sociale text, p_siret text, p_tva_intra text,
  p_adresse text, p_prenom text, p_nom text, p_fonction text, p_email text, p_telephone text, p_message text,
  p_consentement boolean, p_piege text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merci constant jsonb := jsonb_build_object('ok', true, 'message', 'Merci, votre demande est bien enregistrée.');
  v_email text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_site  text := nullif(btrim(coalesce(p_site, '')), '');
  v_insta text := nullif(regexp_replace(btrim(coalesce(p_instagram, '')), '^@+', ''), '');
  v_siret text := nullif(regexp_replace(coalesce(p_siret, ''), '\s', '', 'g'), '');
  v_tva   text := nullif(upper(regexp_replace(coalesce(p_tva_intra, ''), '\s', '', 'g')), '');
  v_tel   text := nullif(btrim(coalesce(p_telephone, '')), '');
  v_msg   text := nullif(btrim(coalesce(p_message, '')), '');
  v_ctrl  constant text := '[<>\x01-\x08\x0b\x0c\x0e-\x1f\x7f​-‏‪-‮⁦-⁩﻿]';
begin
  if not coalesce((select p.pack_digital_ouvert from public.parametres p limit 1), false) then
    raise exception 'L''offre Partenaire Digital ouvrira bientôt.';
  end if;
  if nullif(btrim(coalesce(p_piege, '')), '') is not null then return v_merci; end if;
  if char_length(btrim(coalesce(p_marque, ''))) not between 1 and 120 or p_marque ~ v_ctrl then raise exception 'Indiquez votre marque.' using errcode = '22023'; end if;
  if v_site is not null then
    if v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
    v_site := regexp_replace(v_site, '^http://', 'https://', 'i');
    if v_site !~ '^https://[^\s<>"]+\.[^\s<>"]+$' or char_length(v_site) > 300 then raise exception 'Vérifiez l''adresse de votre site.' using errcode = '22023'; end if;
  end if;
  if v_insta is not null and (char_length(v_insta) > 120 or v_insta ~ '[<>\s]') then raise exception 'Vérifiez votre compte Instagram.' using errcode = '22023'; end if;
  if p_categorie is null or not (p_categorie = any (droits.digital_categories_liste())) then raise exception 'Choisissez la catégorie de vos produits.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_raison_sociale, ''))) not between 1 and 160 or p_raison_sociale ~ v_ctrl then raise exception 'Indiquez votre raison sociale.' using errcode = '22023'; end if;
  if v_siret is not null and v_siret !~ '^[0-9]{14}$' then raise exception 'Le SIRET compte 14 chiffres.' using errcode = '22023'; end if;
  if v_tva is not null and v_tva !~ '^[A-Z]{2}[0-9A-Z]{2,13}$' then raise exception 'Vérifiez votre numéro de TVA intracommunautaire.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_adresse, ''))) not between 5 and 300 or p_adresse ~ v_ctrl then raise exception 'Indiquez votre adresse de facturation.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_prenom, ''))) not between 1 and 80 or p_prenom ~ v_ctrl or p_prenom ~ '[0-9@]' then raise exception 'Vérifiez votre prénom.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_nom, ''))) not between 1 and 80 or p_nom ~ v_ctrl or p_nom ~ '[0-9@]' then raise exception 'Vérifiez votre nom.' using errcode = '22023'; end if;
  if char_length(p_fonction) > 120 or p_fonction ~ v_ctrl then raise exception 'Vérifiez votre fonction.' using errcode = '22023'; end if;
  if v_email is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  if v_tel is not null and (v_tel !~ '^[0-9 +().-]{9,30}$' or char_length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 9) then
    raise exception 'Indiquez un numéro de téléphone valide.' using errcode = '22023';
  end if;
  if char_length(v_msg) > 1500 or v_msg ~ '[<>]' then raise exception 'Votre message : 1 500 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  if p_consentement is not true then raise exception 'Votre accord est nécessaire pour enregistrer votre demande.' using errcode = '22023'; end if;
  if (select count(*) from public.partenaires_digital x where x.source = 'site') >= 500 then return v_merci; end if;

  perform set_config('flore.qui', 'offre digitale du site', true);
  perform set_config('flore.digital_site', 'oui', true);
  insert into public.partenaires_digital (marque, site, instagram, categorie, raison_sociale, siret, tva_intra, adresse, prenom, nom,
                                          fonction, email, telephone, message, consentement_le, source)
  values (btrim(p_marque), v_site, v_insta, p_categorie, btrim(p_raison_sociale), v_siret, v_tva, btrim(p_adresse), btrim(p_prenom),
          btrim(p_nom), nullif(btrim(coalesce(p_fonction, '')), ''), v_email, v_tel, v_msg, now(), 'site');
  perform set_config('flore.digital_site', '', true);
  return v_merci;
end;
$$;

-- Faire avancer une demande
create or replace function public.partenaire_digital_agir(p_id uuid, p_action text, p_lien text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text;
  v_d    public.partenaires_digital;
  v_p    uuid;
  v_slug text;
  v_base text;
  v_n    int := 0;
  v_m    date;
  v_liv  int := 0;
begin
  if not (public.peut('partenaires', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select * into v_d from public.partenaires_digital where id = p_id for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.digital_agir', 'oui', true);
  v_p := v_d.partenaire_id;

  if p_action = 'schar' then
    update public.partenaires_digital set schar_prevenu_le = current_date where id = p_id;

  elsif p_action = 'accepter' then
    if v_d.statut not in ('nouvelle', 'refusee') then raise exception 'Demande déjà acceptée.' using errcode = '22023'; end if;
    if v_d.categorie = 'alimentaire_sg' and (v_d.schar_prevenu_le is null or v_d.schar_prevenu_le > current_date - 14) then
      raise exception 'Marque d''aliments sans gluten : prévenez Schär par écrit et attendez 10 jours ouvrés avant d''accepter (contrat Schär).' using errcode = '23514';
    end if;
    if v_p is null then
      v_base := left(trim(both '-' from regexp_replace(lower(translate(v_d.marque, 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŒÆ',
                                                                         'aaaaaaceeeeiiiinooooouuuuyyoaAAAAAACEEEEIIIINOOOOOUUUUYOA')), '[^a-z0-9]+', '-', 'g')), 50);
      if v_base = '' then v_base := 'partenaire'; end if;
      v_slug := v_base;
      while exists (select 1 from public.partenaires where slug = v_slug) loop v_n := v_n + 1; v_slug := v_base || '-' || v_n; end loop;
      insert into public.partenaires (slug, nom, palier, formule, statut, contact_nom, contact_email, annonce_publique, note, donnees)
      values (v_slug, left(v_d.marque, 160), 'digital', 'Partenaire Digital', 'proposition', left(v_d.prenom || ' ' || v_d.nom, 160), v_d.email, false,
              'Demande du site (offre Partenaire Digital).',
              jsonb_build_object('demande_digital', v_d.id, 'site', v_d.site, 'instagram', v_d.instagram, 'categorie', v_d.categorie))
      returning id into v_p;
    else
      update public.partenaires set statut = 'proposition' where id = v_p and statut in ('decline', 'annule');
    end if;
    update public.partenaires_digital set statut = 'acceptee', statut_le = now(), statut_par = v_qui, partenaire_id = v_p where id = p_id;

  elsif p_action = 'lien' then
    if v_d.statut <> 'acceptee' then raise exception 'Acceptez la demande avant d''ajouter le lien de paiement.' using errcode = '22023'; end if;
    if p_lien is null or btrim(p_lien) !~ '^https://[^\s<>"]+$' or char_length(btrim(p_lien)) > 500 then
      raise exception 'Collez le lien de paiement de la facture Pennylane (il commence par https://).' using errcode = '22023';
    end if;
    update public.partenaires_digital set lien_paiement = btrim(p_lien) where id = p_id;

  elsif p_action = 'payee' then
    if v_d.statut <> 'acceptee' or v_p is null then raise exception 'Acceptez la demande d''abord.' using errcode = '22023'; end if;
    update public.partenaires set statut = 'signe', signe_le = current_date, montant_ht = 1000, palier = 'digital', formule = 'Partenaire Digital'
     where id = v_p;
    -- Les livrables du pack, datés jusqu'au festival (17 avril 2027)
    if not exists (select 1 from public.livrables where partenaire_id = v_p and code like 'digital-%') then
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-page', 'Logo et lien sur la page Partenaires du site', 'Site', current_date + 7, 1),
        (v_p, 'digital-post', 'Post d''annonce dédié sur Instagram', 'Instagram', current_date + 14, 2),
        (v_p, 'digital-une', 'Ajout à la story à la une des partenaires', 'Instagram', current_date + 14, 3),
        (v_p, 'digital-jeu', 'Jeu concours : 2 invitations à faire gagner', 'Instagram', least(date '2027-03-31', current_date + 60), 4);
      v_liv := 4;
      v_m := (date_trunc('month', current_date) + interval '1 month')::date;
      while v_m <= date '2027-04-01' loop
        insert into public.livrables (partenaire_id, code, libelle, categorie, mois, echeance, ordre)
        values (v_p, 'digital-story-' || to_char(v_m, 'YYYY-MM'), 'Story dédiée avec lien', 'Instagram', to_char(v_m, 'YYYY-MM'),
                (v_m + interval '14 days')::date, 10 + v_liv);
        v_liv := v_liv + 1;
        v_m := (v_m + interval '2 months')::date;
      end loop;
    end if;
    -- Sa ligne de recette au BP (Recette · Partenaires), une par marque ; le montant suit ensuite partenaires_vers_budget
    select slug into v_slug from public.partenaires where id = v_p;
    if not exists (select 1 from public.budget_lignes where source = 'partenaires' and donnees ->> 'partenaire' = v_slug) then
      v_n := 1;
      while exists (select 1 from public.budget_lignes where code = 'PD' || v_n) loop v_n := v_n + 1; end loop;
      insert into public.budget_lignes (code, bloc, categorie, poste, pu_ht, tva, q_objectif, source, donnees, ordre)
      values ('PD' || v_n, 'Recette', 'Partenaires',
              left(v_d.marque || ', Partenaire Digital (payé le ' || to_char(current_date, 'DD/MM/YYYY') || ')', 400), 1000, 0.2, 1, 'partenaires',
              jsonb_build_object('partenaire', v_slug, 'nom', left(v_d.marque, 160) || ' · Partenaire Digital (payé)', 'formule', '', 'adulte', 0, 'tva_2026', 0),
              coalesce((select max(ordre) from public.budget_lignes where bloc = 'Recette' and categorie = 'Partenaires'), 20) + 1);
    end if;
    update public.partenaires_digital set statut = 'payee', statut_le = now(), statut_par = v_qui, paye_le = current_date where id = p_id;

  elsif p_action = 'refuser' then
    if v_d.statut = 'payee' then raise exception 'Une demande payée ne se refuse pas ici.' using errcode = '22023'; end if;
    if v_p is not null then update public.partenaires set statut = 'decline' where id = v_p and statut <> 'signe'; end if;
    update public.partenaires_digital set statut = 'refusee', statut_le = now(), statut_par = v_qui where id = p_id;

  elsif p_action = 'rouvrir' then
    if v_d.statut <> 'refusee' then raise exception 'Seule une demande refusée se rouvre.' using errcode = '22023'; end if;
    update public.partenaires_digital set statut = 'nouvelle', statut_le = now(), statut_par = v_qui where id = p_id;
  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.digital_agir', '', true);
  select * into v_d from public.partenaires_digital where id = p_id;
  return jsonb_build_object('id', v_d.id, 'statut', v_d.statut, 'partenaire_id', v_d.partenaire_id, 'schar_prevenu_le', v_d.schar_prevenu_le,
                            'lien_paiement', v_d.lien_paiement, 'paye_le', v_d.paye_le, 'livrables_crees', v_liv);
end;
$$;

create trigger parametres_digital_interrupteur after update of pack_digital_ouvert on public.parametres
  for each row when (old.pack_digital_ouvert is distinct from new.pack_digital_ouvert)
  execute function droits.digital_interrupteur();

revoke execute on function droits.digital_categories_liste(), droits.partenaires_digital_controler(), droits.digital_interrupteur(),
  public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text),
  public.partenaire_digital_agir(uuid, text, text)
  from public, anon;
revoke execute on function droits.digital_interrupteur() from authenticated;
grant execute on function droits.digital_categories_liste(), droits.partenaires_digital_controler() to authenticated;
grant execute on function
  public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text),
  public.partenaire_digital_agir(uuid, text, text)
  to authenticated;

-- ======================================================================
-- 20261214160000_espace_partenaire.sql
-- ======================================================================
-- FLORE 2027 · Espace partenaire (demande de Morgan du 13/12/2026 : « chaque partenaire a son espace pour les contrats, les
-- échanges, les livrables et suivre », « connecté à ce qu'on a créé dans le Dashboard »). Aucune donnée en double : l'espace
-- lit les tables du QG (partenaires, partenaires_docs, association_docs, livrables, invites, partenaires_digital).
--
--   partenaires.emails_acces / acces_ouvert   qui peut se connecter, fermé par défaut ; réglé par l'admin complet seul
--   partenaires_docs.partage, association_docs.partage   un document n'est montré au partenaire que si FLORE le partage
--   partenaires_messages                       le fil d'échanges entre le partenaire et FLORE
--   droits.mon_partenaire_id()                 le partenaire de la personne connectée (accès ouvert seulement)
--   partenaire_espace_lire()                   tout ce que voit le partenaire, sans note interne ni montant d'un autre
--   partenaire_doc_lire(id)                    un document partagé (aperçu HTML)
--   partenaire_message_envoyer(texte)          écrire à FLORE
--   partenaire_infos(site, instagram, texte)   ses liens et son texte de présentation, relus par FLORE avant usage
--   partenaire_invite_ajouter(nom, places, note) / partenaire_invite_retirer(id)   ses invités, dans le quota du contrat
--   partenaire_message_flore(partenaire, texte) / partenaire_messages_lus(partenaire)   côté QG, rubrique partenaires
-- La connexion par code est permise aux adresses d'un partenaire à l'accès ouvert. Aucun e-mail n'est envoyé.

-- 1. Accès
alter table public.partenaires
  add column emails_acces text[] not null default '{}' check (cardinality(emails_acces) <= 5),
  add column acces_ouvert boolean not null default false;
comment on column public.partenaires.emails_acces is 'Adresses qui se connectent à l''espace partenaire (5 au plus). Réglé par l''admin complet.';
comment on column public.partenaires.acces_ouvert is 'Espace partenaire ouvert : faux par défaut. Réglé par l''admin complet.';

create or replace function droits.partenaires_acces_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_e text;
begin
  if tg_op = 'UPDATE' and new.emails_acces is not distinct from old.emails_acces and new.acces_ouvert is not distinct from old.acces_ouvert then
    return new;
  end if;
  if tg_op = 'INSERT' and cardinality(new.emails_acces) = 0 and not new.acces_ouvert then return new; end if;
  if current_user = 'authenticated' and not public.est_admin_complet() then
    raise exception 'Seul l''administrateur ouvre l''espace d''un partenaire.' using errcode = '42501';
  end if;
  new.emails_acces := coalesce((select array_agg(distinct x order by x) from unnest(new.emails_acces) u(y)
                                 cross join lateral (select lower(btrim(y)) x) n where x <> ''), '{}');
  foreach v_e in array new.emails_acces loop
    if v_e !~ '^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$' then raise exception 'Adresse invalide : %', v_e using errcode = '22023'; end if;
    if exists (select 1 from public.partenaires p where p.id <> new.id and v_e = any (p.emails_acces)) then
      raise exception 'L''adresse % ouvre déjà l''espace d''un autre partenaire.', v_e using errcode = '23505';
    end if;
  end loop;
  return new;
end;
$$;
create trigger partenaires_acces_a_controler before insert or update of emails_acces, acces_ouvert on public.partenaires
  for each row execute function droits.partenaires_acces_controler();

create or replace function droits.mon_partenaire_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.partenaires p
   where p.acces_ouvert and public.email_connecte() is not null and public.email_connecte() = any (p.emails_acces)
   limit 1
$$;

-- La connexion par code : les adresses d'un partenaire à l'accès ouvert s'ajoutent aux adresses permises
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))) then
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

-- 2. Documents partagés
alter table public.partenaires_docs add column partage boolean not null default false;
alter table public.association_docs add column partage boolean not null default false;
comment on column public.partenaires_docs.partage is 'Visible dans l''espace du partenaire (faux par défaut).';
comment on column public.association_docs.partage is 'Document d''un partenaire visible et téléchargeable dans son espace (faux par défaut).';

-- Le partenaire télécharge le fichier d'un document partagé avec lui, rien d'autre du bucket
create policy association_fichier_partenaire on storage.objects for select to authenticated
  using (bucket_id = 'association' and exists (
    select 1 from public.association_docs d
     where d.chemin = name and d.partage and d.partenaire_id is not null and d.partenaire_id = (select droits.mon_partenaire_id())));

-- 3. Échanges
create table public.partenaires_messages (
  id               uuid primary key default gen_random_uuid(),
  partenaire_id    uuid not null references public.partenaires (id) on delete cascade,
  auteur           text not null check (auteur in ('partenaire', 'flore')),
  auteur_email     text,
  texte            text not null check (char_length(btrim(texte)) between 1 and 4000),
  lu_flore_le      timestamptz,
  lu_partenaire_le timestamptz,
  cree_le          timestamptz not null default now()
);
create index partenaires_messages_fil on public.partenaires_messages (partenaire_id, cree_le);
alter table public.partenaires_messages enable row level security;
create policy partenaires_messages_lecture on public.partenaires_messages for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture') or (select public.est_admin_complet()));
revoke all on public.partenaires_messages from public, anon, authenticated;
grant select on public.partenaires_messages to authenticated;
grant all on public.partenaires_messages to service_role;

-- 4. Ce que voit le partenaire
create or replace function public.partenaire_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
  v_p  public.partenaires;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.partenaires where id = v_id;
  update public.partenaires_messages set lu_partenaire_le = now() where partenaire_id = v_id and auteur = 'flore' and lu_partenaire_le is null;
  return jsonb_build_object(
    'partenaire', jsonb_build_object('nom', v_p.nom, 'palier', v_p.palier, 'formule', v_p.formule, 'statut', v_p.statut, 'signe_le', v_p.signe_le,
                                     'montant_ht', v_p.montant_ht, 'annonce_publique', v_p.annonce_publique, 'annonce_le', v_p.annonce_le,
                                     'invitations_quota', v_p.invitations_quota, 'couleur', v_p.couleur,
                                     'infos', coalesce(v_p.donnees -> 'espace', '{}'::jsonb)),
    'moi', public.email_connecte(),
    'livrables', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'libelle', l.libelle, 'categorie', l.categorie, 'mois', l.mois,
                                                               'echeance', l.echeance, 'statut', l.statut) order by l.echeance nulls last, l.ordre)
                             from public.livrables l where l.partenaire_id = v_id and l.statut <> 'sans_objet'), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(x order by x ->> 'date' desc) from (
        select jsonb_build_object('id', d.id, 'source', 'apercu', 'type', d.type, 'titre', d.titre, 'statut', d.statut, 'version', d.version, 'date', d.maj_le) x
          from public.partenaires_docs d where d.partenaire_id = v_id and d.partage
        union all
        select jsonb_build_object('id', a.id, 'source', 'fichier', 'type', a.categorie, 'titre', a.titre, 'statut', a.statut, 'chemin', a.chemin,
                                  'type_mime', a.type_mime, 'date', coalesce(a.date_doc::timestamptz, a.maj_le))
          from public.association_docs a where a.partenaire_id = v_id and a.partage and a.chemin is not null) t), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'auteur', m.auteur, 'texte', m.texte, 'le', m.cree_le,
                                                              'lu', m.lu_flore_le is not null) order by m.cree_le)
                            from public.partenaires_messages m where m.partenaire_id = v_id), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'places', i.places, 'confirme', i.confirme, 'note', i.note) order by i.cree_le)
                           from public.invites i where i.partenaire_id = v_id), '[]'::jsonb),
    'paiement', (select jsonb_build_object('statut', g.statut, 'lien', g.lien_paiement, 'paye_le', g.paye_le)
                   from public.partenaires_digital g where g.partenaire_id = v_id order by g.cree_le desc limit 1)
  );
end;
$$;

create or replace function public.partenaire_doc_lire(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'titre', d.titre, 'type', d.type, 'statut', d.statut, 'version', d.version, 'html', d.html, 'date', d.maj_le)
    from public.partenaires_docs d
   where d.id = p_id and d.partage and d.partenaire_id = droits.mon_partenaire_id()
$$;

create or replace function public.partenaire_message_envoyer(p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
  v_t  text := btrim(coalesce(p_texte, ''));
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Votre message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  if (select count(*) from public.partenaires_messages m where m.partenaire_id = v_id and m.auteur = 'partenaire' and m.cree_le > now() - interval '1 day') >= 30 then
    raise exception 'Beaucoup de messages aujourd''hui : écrivez-nous à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.partenaires_messages (partenaire_id, auteur, auteur_email, texte) values (v_id, 'partenaire', public.email_connecte(), v_t);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_infos(p_site text, p_instagram text, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := droits.mon_partenaire_id();
  v_site  text := nullif(btrim(coalesce(p_site, '')), '');
  v_insta text := nullif(regexp_replace(btrim(coalesce(p_instagram, '')), '^@+', ''), '');
  v_txt   text := nullif(btrim(coalesce(p_texte, '')), '');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_site is not null then
    if v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
    v_site := regexp_replace(v_site, '^http://', 'https://', 'i');
    if v_site !~ '^https://[^\s<>"]+\.[^\s<>"]+$' or char_length(v_site) > 300 then raise exception 'Vérifiez l''adresse de votre site.' using errcode = '22023'; end if;
  end if;
  if v_insta is not null and (char_length(v_insta) > 120 or v_insta ~ '[<>\s/]') then raise exception 'Vérifiez votre compte Instagram.' using errcode = '22023'; end if;
  if char_length(v_txt) > 1200 or v_txt ~ '[<>]' then raise exception 'Votre présentation : 1 200 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  update public.partenaires
     set donnees = coalesce(donnees, '{}'::jsonb) || jsonb_build_object('espace', jsonb_build_object('site', v_site, 'instagram', v_insta, 'texte', v_txt, 'maj_le', now()))
   where id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_invite_ajouter(p_nom text, p_places int, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_partenaire_id();
  v_p   public.partenaires;
  v_nom text := btrim(coalesce(p_nom, ''));
  v_n   text := nullif(btrim(coalesce(p_note, '')), '');
  v_i   uuid;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_p from public.partenaires where id = v_id;
  if v_p.invitations_quota is null or v_p.invitations_quota = 0 then raise exception 'Vos invitations ne sont pas encore ouvertes.' using errcode = '22023'; end if;
  if char_length(v_nom) not between 2 and 160 or v_nom ~ '[<>0-9@]' then raise exception 'Indiquez le prénom et le nom de l''invité.' using errcode = '22023'; end if;
  if p_places is null or p_places not between 1 and 10 then raise exception 'De 1 à 10 places par invité.' using errcode = '22023'; end if;
  if char_length(v_n) > 300 or v_n ~ '[<>]' then raise exception 'Note : 300 caractères au plus.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  insert into public.invites (nom, structure, type, places, partenaire_id, note)
  values (v_nom, left(v_p.nom, 200), 'partenaire', p_places, v_id, coalesce(v_n || ' · ', '') || 'Ajouté par le partenaire')
  returning id into v_i;
  return jsonb_build_object('ok', true, 'id', v_i);
end;
$$;

create or replace function public.partenaire_invite_retirer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  delete from public.invites i where i.id = p_id and i.partenaire_id = v_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
  if not found then raise exception 'Cet invité ne peut pas être retiré.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- 5. Côté QG
create or replace function public.partenaire_message_flore(p_partenaire uuid, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t text := btrim(coalesce(p_texte, ''));
begin
  if not (droits.partenaire_permis(p_partenaire, 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  insert into public.partenaires_messages (partenaire_id, auteur, auteur_email, texte, lu_flore_le) values (p_partenaire, 'flore', public.email_connecte(), v_t, now());
  update public.partenaires_messages set lu_flore_le = now() where partenaire_id = p_partenaire and auteur = 'partenaire' and lu_flore_le is null;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_messages_lus(p_partenaire uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (droits.partenaire_permis(p_partenaire, 'lecture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  update public.partenaires_messages set lu_flore_le = now() where partenaire_id = p_partenaire and auteur = 'partenaire' and lu_flore_le is null;
end;
$$;

revoke execute on function droits.partenaires_acces_controler(), droits.mon_partenaire_id(),
  public.partenaire_espace_lire(), public.partenaire_doc_lire(uuid), public.partenaire_message_envoyer(text), public.partenaire_infos(text, text, text),
  public.partenaire_invite_ajouter(text, int, text), public.partenaire_invite_retirer(uuid),
  public.partenaire_message_flore(uuid, text), public.partenaire_messages_lus(uuid)
  from public, anon;
grant execute on function droits.partenaires_acces_controler(), droits.mon_partenaire_id(),
  public.partenaire_espace_lire(), public.partenaire_doc_lire(uuid), public.partenaire_message_envoyer(text), public.partenaire_infos(text, text, text),
  public.partenaire_invite_ajouter(text, int, text), public.partenaire_invite_retirer(uuid),
  public.partenaire_message_flore(uuid, text), public.partenaire_messages_lus(uuid)
  to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;

-- ======================================================================
-- 20261214170000_espace_club.sql
-- ======================================================================
-- FLORE 2027 · Espace membre du Club Influence (demande de Morgan du 13/12/2026 : espace « comme les exposants, en plus
-- simple »). Un membre accepté se connecte par code quand Morgan a ouvert les espaces (parametres.club_espace_ouvert) :
--   - ses 2 invitations (elle + 1, 11h à 22h) : créées d'office dans la liste des invitations à l'acceptation, retirées
--     si le membre est retiré ou refusé (sauf déjà pointées le jour J) ;
--   - ses demandes de jeu concours (2 places à faire gagner) et de contenus en collab : acceptées ou refusées par FLORE,
--     la réponse s'affiche dans son espace ;
--   - jeu concours accepté : elle saisit prénom, nom et e-mail du gagnant, l'invitation (2 places) se crée pour que
--     FLORE l'envoie ;
--   - son code promo (saisi par FLORE après création dans Weezevent) ;
--   - sa fiche publique sur le site : double accord, le sien (fiche_membre) et celui de FLORE (fiche_flore).
-- Aucun e-mail n'est envoyé.

alter table public.parametres add column club_espace_ouvert boolean not null default false;
comment on column public.parametres.club_espace_ouvert is 'Espaces des membres du Club Influence ouverts (connexion par code des membres acceptés). Faux par défaut.';

alter table public.club_membres
  add column invite_id   uuid references public.invites (id) on delete set null,
  add column code_promo  text check (code_promo ~ '^[A-Z0-9-]{3,30}$'),
  add column bio         text check (char_length(bio) <= 600 and bio !~ '[<>]'),
  add column fiche_membre boolean not null default false,
  add column fiche_flore  boolean not null default false;
comment on column public.club_membres.fiche_membre is 'Le membre accepte sa fiche publique sur le site (réglé par le membre seul).';
comment on column public.club_membres.fiche_flore is 'FLORE accepte de publier sa fiche (rubrique club en écriture).';

-- Le choix du membre ne se change que par lui ; l'invitation n'est posée que par la base
create or replace function droits.club_membres_verrous()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.fiche_membre is distinct from old.fiche_membre and coalesce(current_setting('flore.club_membre', true), '') <> 'oui' then
      raise exception 'Seul le membre accepte sa fiche publique.' using errcode = '42501';
    end if;
    -- Vider le lien reste permis (invitation supprimée dans l'onglet Invitations : « on delete set null »)
    if new.invite_id is distinct from old.invite_id and new.invite_id is not null and coalesce(current_setting('flore.club_invite', true), '') <> 'oui' then
      new.invite_id := old.invite_id;
    end if;
  else
    new.fiche_membre := false; new.invite_id := null;
  end if;
  if new.code_promo is not null then new.code_promo := upper(btrim(new.code_promo)); end if;
  return new;
end;
$$;
create trigger club_membres_b_verrous before insert or update on public.club_membres
  for each row execute function droits.club_membres_verrous();

-- Accepté : 2 invitations d'office ; retiré ou refusé : invitation retirée si personne n'est encore venu
create or replace function droits.club_membres_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i uuid;
begin
  if new.statut = 'accepte' and new.invite_id is null then
    insert into public.invites (nom, structure, type, places, confirme, note)
    values (left(new.prenom || ' ' || new.nom || ' (@' || new.pseudo || ')', 160), 'Club Influence', 'grand_public', 2, true,
            'Club Influence : elle + 1, festival de 11h à 22h')
    returning id into v_i;
    perform set_config('flore.club_invite', 'oui', true);
    update public.club_membres set invite_id = v_i where id = new.id;
    perform set_config('flore.club_invite', '', true);
  elsif new.statut in ('retire', 'refuse') and new.invite_id is not null then
    delete from public.invites i where i.id = new.invite_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
    if found then
      perform set_config('flore.club_invite', 'oui', true);
      update public.club_membres set invite_id = null where id = new.id;
      perform set_config('flore.club_invite', '', true);
    end if;
  end if;
  return null;
end;
$$;
create trigger club_membres_invitation after insert or update of statut on public.club_membres
  for each row when (new.statut in ('accepte', 'retire', 'refuse')) execute function droits.club_membres_invitation();

-- Fiche supprimée : son invitation part avec elle si personne n'est encore venu
create or replace function droits.club_membres_suppression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.invite_id is not null then
    delete from public.invites i where i.id = old.invite_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
  end if;
  return null;
end;
$$;
create trigger club_membres_suppression after delete on public.club_membres
  for each row execute function droits.club_membres_suppression();
revoke execute on function droits.club_membres_suppression() from public, anon, authenticated;

grant select (invite_id, code_promo, bio, fiche_membre, fiche_flore) on public.club_membres to authenticated;
grant update (code_promo, bio, fiche_flore) on public.club_membres to authenticated;

-- Demandes du membre : jeu concours, contenu en collab
create table public.club_demandes (
  id            uuid primary key default gen_random_uuid(),
  membre_id     uuid not null references public.club_membres (id) on delete cascade,
  type          text not null check (type in ('jeu_concours', 'collab')),
  description   text not null check (char_length(btrim(description)) between 5 and 1500 and description !~ '[<>]'),
  reseau        text check (reseau = any (droits.club_reseaux_liste())),
  date_prevue   date,
  statut        text not null default 'nouvelle' check (statut in ('nouvelle', 'acceptee', 'refusee')),
  reponse       text check (char_length(reponse) <= 1000),
  traite_le     timestamptz,
  traite_par    text,
  gagnant_prenom text check (char_length(gagnant_prenom) <= 80),
  gagnant_nom    text check (char_length(gagnant_nom) <= 80),
  gagnant_email  text check (char_length(gagnant_email) <= 300),
  gagnant_invite_id uuid references public.invites (id) on delete set null,
  cree_le       timestamptz not null default now()
);
create index club_demandes_membre on public.club_demandes (membre_id, cree_le desc);
alter table public.club_demandes enable row level security;
create policy club_demandes_lecture on public.club_demandes for select to authenticated
  using ((select public.peut('club', 'lecture')) or (select public.est_admin_complet()));
revoke all on public.club_demandes from public, anon, authenticated;
grant select on public.club_demandes to authenticated;
grant all on public.club_demandes to service_role;

-- Le membre connecté : accepté, espaces ouverts, son adresse
create or replace function droits.mon_club_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.club_membres m
   where m.statut = 'accepte' and public.email_connecte() is not null and m.email = public.email_connecte()
     and coalesce((select p.club_espace_ouvert from public.parametres p limit 1), false)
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))) then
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

create or replace function public.club_espace_lire()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_m  public.club_membres;
begin
  if v_id is null then return null; end if;
  select * into v_m from public.club_membres where id = v_id;
  return jsonb_build_object(
    'membre', jsonb_build_object('prenom', v_m.prenom, 'nom', v_m.nom, 'pseudo', v_m.pseudo, 'ville', v_m.ville, 'reseaux', v_m.reseaux,
                                 'reseau_principal', v_m.reseau_principal, 'abonnes_max', v_m.abonnes_max, 'membre_depuis', v_m.statut_le,
                                 'code_promo', v_m.code_promo, 'bio', v_m.bio, 'fiche_membre', v_m.fiche_membre, 'fiche_flore', v_m.fiche_flore),
    'invitation', (select jsonb_build_object('places', i.places, 'confirme', i.confirme) from public.invites i where i.id = v_m.invite_id),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'description', d.description, 'reseau', d.reseau, 'date_prevue', d.date_prevue,
                                                              'statut', d.statut, 'reponse', d.reponse, 'traite_le', d.traite_le, 'cree_le', d.cree_le,
                                                              'gagnant', case when d.gagnant_nom is null then null else d.gagnant_prenom || ' ' || d.gagnant_nom end) order by d.cree_le desc)
                            from public.club_demandes d where d.membre_id = v_id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.club_demande_envoyer(p_type text, p_description text, p_reseau text, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_type not in ('jeu_concours', 'collab') then raise exception 'Choisissez jeu concours ou contenu en collab.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 5 and 1500 or p_description ~ '[<>]' then
    raise exception 'Décrivez votre idée en quelques mots (1 500 caractères au plus).' using errcode = '22023';
  end if;
  if p_reseau is not null and not (p_reseau = any (droits.club_reseaux_liste())) then raise exception 'Réseau inconnu.' using errcode = '22023'; end if;
  if p_date is not null and (p_date < current_date or p_date > date '2027-04-30') then raise exception 'Choisissez une date d''ici fin avril 2027.' using errcode = '22023'; end if;
  if p_type = 'jeu_concours' and exists (select 1 from public.club_demandes d where d.membre_id = v_id and d.type = 'jeu_concours' and d.statut <> 'refusee') then
    raise exception 'Un jeu concours par membre : le vôtre est déjà demandé.' using errcode = '22023';
  end if;
  if (select count(*) from public.club_demandes d where d.membre_id = v_id and d.cree_le > now() - interval '1 day') >= 10 then
    raise exception 'Beaucoup de demandes aujourd''hui : écrivez-nous à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.club_demandes (membre_id, type, description, reseau, date_prevue) values (v_id, p_type, btrim(p_description), p_reseau, p_date);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.club_gagnant(p_demande uuid, p_prenom text, p_nom text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_club_id();
  v_d   public.club_demandes;
  v_m   public.club_membres;
  v_e   text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_i   uuid;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_d from public.club_demandes where id = p_demande and membre_id = v_id for update;
  if not found or v_d.type <> 'jeu_concours' or v_d.statut <> 'acceptee' then raise exception 'Ce jeu concours n''est pas accepté.' using errcode = '22023'; end if;
  if v_d.gagnant_invite_id is not null then raise exception 'Le gagnant est déjà enregistré : écrivez-nous pour le changer.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_prenom, ''))) not between 1 and 80 or p_prenom ~ '[<>0-9@]' then raise exception 'Vérifiez le prénom.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_nom, ''))) not between 1 and 80 or p_nom ~ '[<>0-9@]' then raise exception 'Vérifiez le nom.' using errcode = '22023'; end if;
  if v_e is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  select * into v_m from public.club_membres where id = v_id;
  insert into public.invites (nom, structure, type, places, confirme, note)
  values (left(btrim(p_prenom) || ' ' || btrim(p_nom), 160), 'Club Influence', 'grand_public', 2, false,
          left('Gagnant du jeu concours de @' || v_m.pseudo || ' · ' || v_e || ' · invitation à envoyer par FLORE', 2000))
  returning id into v_i;
  update public.club_demandes set gagnant_prenom = btrim(p_prenom), gagnant_nom = btrim(p_nom), gagnant_email = v_e, gagnant_invite_id = v_i where id = p_demande;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.club_profil(p_bio text, p_fiche boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_b  text := nullif(btrim(coalesce(p_bio, '')), '');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_b) > 600 or v_b ~ '[<>]' then raise exception 'Votre présentation : 600 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  perform set_config('flore.club_membre', 'oui', true);
  update public.club_membres set bio = v_b, fiche_membre = coalesce(p_fiche, false) where id = v_id;
  perform set_config('flore.club_membre', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- Côté QG : accepter ou refuser une demande (rubrique club en écriture)
create or replace function public.club_demande_decider(p_id uuid, p_statut text, p_reponse text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_statut not in ('nouvelle', 'acceptee', 'refusee') then raise exception 'Statut inconnu.' using errcode = '22023'; end if;
  if char_length(p_reponse) > 1000 then raise exception 'Réponse : 1 000 caractères au plus.' using errcode = '22023'; end if;
  update public.club_demandes
     set statut = p_statut, reponse = coalesce(nullif(btrim(coalesce(p_reponse, '')), ''), reponse),
         traite_le = case when p_statut = 'nouvelle' then null else now() end, traite_par = coalesce(public.email_connecte(), 'claude')
   where id = p_id and gagnant_invite_id is null;
  if not found then raise exception 'Demande introuvable, ou gagnant déjà enregistré.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Les 2 invitations des membres déjà acceptés
do $$
begin
  perform set_config('flore.qui', 'migration espace_club', true);
  update public.club_membres set statut = statut where statut = 'accepte' and invite_id is null;
end $$;

revoke execute on function droits.club_membres_verrous(), droits.club_membres_invitation(), droits.mon_club_id(),
  public.club_espace_lire(), public.club_demande_envoyer(text, text, text, date), public.club_gagnant(uuid, text, text, text),
  public.club_profil(text, boolean), public.club_demande_decider(uuid, text, text)
  from public, anon;
revoke execute on function droits.club_membres_invitation() from authenticated;
grant execute on function droits.club_membres_verrous(), droits.mon_club_id(),
  public.club_espace_lire(), public.club_demande_envoyer(text, text, text, date), public.club_gagnant(uuid, text, text, text),
  public.club_profil(text, boolean), public.club_demande_decider(uuid, text, text)
  to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;

-- ======================================================================
-- 20261214180000_espace_partenaire_logo.sql
-- ======================================================================
-- FLORE 2027 · Espace partenaire : le logo de la fiche du QG (partenaires.donnees.logo, adresse https ou image intégrée)
-- s'affiche en tête de l'espace du partenaire. Seul changement : la clé « logo » dans partenaire_espace_lire().

create or replace function public.partenaire_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
  v_p  public.partenaires;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.partenaires where id = v_id;
  update public.partenaires_messages set lu_partenaire_le = now() where partenaire_id = v_id and auteur = 'flore' and lu_partenaire_le is null;
  return jsonb_build_object(
    'partenaire', jsonb_build_object('nom', v_p.nom, 'palier', v_p.palier, 'formule', v_p.formule, 'statut', v_p.statut, 'signe_le', v_p.signe_le,
                                     'montant_ht', v_p.montant_ht, 'annonce_publique', v_p.annonce_publique, 'annonce_le', v_p.annonce_le,
                                     'invitations_quota', v_p.invitations_quota, 'couleur', v_p.couleur,
                                     'logo', case when v_p.donnees ->> 'logo' ~ '^(https://|data:image/(png|webp|jpeg|svg\+xml);base64,)' then v_p.donnees ->> 'logo' end,
                                     'infos', coalesce(v_p.donnees -> 'espace', '{}'::jsonb)),
    'moi', public.email_connecte(),
    'livrables', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'libelle', l.libelle, 'categorie', l.categorie, 'mois', l.mois,
                                                               'echeance', l.echeance, 'statut', l.statut) order by l.echeance nulls last, l.ordre)
                             from public.livrables l where l.partenaire_id = v_id and l.statut <> 'sans_objet'), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(x order by x ->> 'date' desc) from (
        select jsonb_build_object('id', d.id, 'source', 'apercu', 'type', d.type, 'titre', d.titre, 'statut', d.statut, 'version', d.version, 'date', d.maj_le) x
          from public.partenaires_docs d where d.partenaire_id = v_id and d.partage
        union all
        select jsonb_build_object('id', a.id, 'source', 'fichier', 'type', a.categorie, 'titre', a.titre, 'statut', a.statut, 'chemin', a.chemin,
                                  'type_mime', a.type_mime, 'date', coalesce(a.date_doc::timestamptz, a.maj_le))
          from public.association_docs a where a.partenaire_id = v_id and a.partage and a.chemin is not null) t), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'auteur', m.auteur, 'texte', m.texte, 'le', m.cree_le,
                                                              'lu', m.lu_flore_le is not null) order by m.cree_le)
                            from public.partenaires_messages m where m.partenaire_id = v_id), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'places', i.places, 'confirme', i.confirme, 'note', i.note) order by i.cree_le)
                           from public.invites i where i.partenaire_id = v_id), '[]'::jsonb),
    'paiement', (select jsonb_build_object('statut', g.statut, 'lien', g.lien_paiement, 'paye_le', g.paye_le)
                   from public.partenaires_digital g where g.partenaire_id = v_id order by g.cree_le desc limit 1)
  );
end;
$$;

revoke execute on function public.partenaire_espace_lire() from public, anon;
grant execute on function public.partenaire_espace_lire() to authenticated;

-- ======================================================================
-- 20261214190000_espaces_benevole_presse.sql
-- ======================================================================
-- FLORE 2027 · Espaces bénévole et presse (demande de Morgan du 13/12/2026 : « les bénévoles, la presse, le Club :
-- chacun leur compte et leur plateforme, tout connecté au Dashboard »).
--
-- Même principe que l'espace partenaire et l'espace Club Influence : connexion par code à 6 chiffres sur
-- exposants.flore-festival.fr, aucune lecture directe des tables, tout passe par des fonctions qui ne rendent que
-- ce qui concerne la personne connectée. Fermé par défaut : rien ne s'ouvre tant que Morgan n'a pas cliqué.
--
--   Bénévole (/benevole/)      une personne de type bénévole, candidate, en attente ou acceptée, dont l'adresse est dans
--                              ses coordonnées (la candidature du site suffit : elle suit sa candidature, puis son équipe
--                              et ses postes) ; parametres.benevole_espace_ouvert
--     benevole_espace_lire()   son profil, son équipe (nom, mission, canal, responsable), ses postes, le fil de messages
--     benevole_profil(...)     ses disponibilités, sa taille de t-shirt, son téléphone, ses compétences
--   Presse (/presse/)          un journaliste dont une demande du portail n'est pas refusée ; parametres.presse_espace_ouvert
--     presse_espace_lire()     son identité, ses demandes et leur suite (accréditation : nombre de places), le fil
--     presse_espace_demander() une nouvelle demande (interview, accréditation, question, visuels), avec son identité
--   Fil commun (espaces_messages) : espace_message_envoyer() côté membre ; espace_message_flore() et
--   espace_messages_lus() côté QG (rubrique equipes pour les bénévoles, presse pour la presse).
--
-- Aucun e-mail n'est envoyé. Aucune fonction n'est ouverte aux visiteurs anonymes. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Interrupteurs
-- ===========================================================================
alter table public.parametres
  add column benevole_espace_ouvert boolean not null default false,
  add column presse_espace_ouvert boolean not null default false;
comment on column public.parametres.benevole_espace_ouvert is 'Espaces des bénévoles ouverts (connexion par code). Faux par défaut.';
comment on column public.parametres.presse_espace_ouvert is 'Espaces presse ouverts (connexion par code). Faux par défaut.';

-- ===========================================================================
-- 2. Qui est connecté
-- ===========================================================================
create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and p.type = 'benevole' and p.statut in ('candidat', 'en_attente', 'accepte')
     and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false)
   limit 1
$$;

create or replace function droits.mon_email_presse()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte()
   where public.email_connecte() is not null
     and exists (select 1 from public.presse_demandes d where d.email = public.email_connecte() and d.statut <> 'refusee')
     and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false)
$$;

-- ===========================================================================
-- 3. Le fil de messages commun
-- ===========================================================================
create table public.espaces_messages (
  id           uuid primary key default gen_random_uuid(),
  espace       text not null check (espace in ('benevole', 'presse')),
  cible        text not null check (char_length(cible) between 1 and 300),   -- bénévole : id de la personne ; presse : e-mail
  auteur       text not null check (auteur in ('membre', 'flore')),
  auteur_email text,
  texte        text not null check (char_length(btrim(texte)) between 1 and 4000),
  lu_flore_le  timestamptz,
  lu_membre_le timestamptz,
  cree_le      timestamptz not null default now()
);
create index espaces_messages_fil on public.espaces_messages (espace, cible, cree_le);
alter table public.espaces_messages enable row level security;
create policy espaces_messages_lecture on public.espaces_messages for select to authenticated
  using ((espace = 'benevole' and (select public.peut('equipes', 'lecture')))
      or (espace = 'presse' and (select public.peut('presse', 'lecture')))
      or (select public.est_admin_complet()));
revoke all on public.espaces_messages from public, anon, authenticated;
grant select on public.espaces_messages to authenticated;
grant all on public.espaces_messages to service_role;
comment on table public.espaces_messages is 'Fil entre FLORE et un bénévole ou un journaliste. Écriture par espace_message_envoyer et espace_message_flore.';

create or replace function droits.espace_cible(p_espace text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_espace when 'benevole' then droits.mon_benevole_id()::text when 'presse' then droits.mon_email_presse() end
$$;

create or replace function droits.espace_fil(p_espace text, p_cible text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('auteur', m.auteur, 'texte', m.texte, 'cree_le', m.cree_le, 'lu', m.lu_flore_le is not null)
                            order by m.cree_le), '[]'::jsonb)
    from public.espaces_messages m where m.espace = p_espace and m.cible = p_cible
$$;

create or replace function public.espace_message_envoyer(p_espace text, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c text := droits.espace_cible(p_espace);
  v_t text := btrim(coalesce(p_texte, ''));
begin
  if v_c is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Votre message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  if (select count(*) from public.espaces_messages m where m.espace = p_espace and m.cible = v_c and m.auteur = 'membre'
        and m.cree_le > now() - interval '1 day') >= 30 then
    raise exception 'Beaucoup de messages aujourd''hui : écrivez-nous à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.espaces_messages (espace, cible, auteur, auteur_email, texte) values (p_espace, v_c, 'membre', public.email_connecte(), v_t);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function droits.espace_rubrique(p_espace text)
returns text language sql immutable set search_path = ''
as $$ select case p_espace when 'benevole' then 'equipes' when 'presse' then 'presse' end $$;

create or replace function public.espace_message_flore(p_espace text, p_cible text, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t text := btrim(coalesce(p_texte, ''));
  v_c text := case when p_espace = 'presse' then lower(btrim(p_cible)) else btrim(p_cible) end;
begin
  if droits.espace_rubrique(p_espace) is null then raise exception 'Espace inconnu.' using errcode = '22023'; end if;
  if not (public.peut(droits.espace_rubrique(p_espace), 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  if p_espace = 'benevole' and not exists (select 1 from public.personnes p where p.id::text = v_c and p.type = 'benevole') then
    raise exception 'Bénévole introuvable.' using errcode = '22023';
  end if;
  if p_espace = 'presse' and not exists (select 1 from public.presse_demandes d where d.email = v_c) then
    raise exception 'Journaliste introuvable.' using errcode = '22023';
  end if;
  insert into public.espaces_messages (espace, cible, auteur, auteur_email, texte, lu_flore_le)
  values (p_espace, v_c, 'flore', coalesce(public.email_connecte(), 'claude'), v_t, now());
  update public.espaces_messages set lu_flore_le = now() where espace = p_espace and cible = v_c and auteur = 'membre' and lu_flore_le is null;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.espace_messages_lus(p_espace text, p_cible text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if droits.espace_rubrique(p_espace) is null
     or not (public.peut(droits.espace_rubrique(p_espace), 'lecture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  update public.espaces_messages set lu_flore_le = now()
   where espace = p_espace and cible = p_cible and auteur = 'membre' and lu_flore_le is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 4. Espace bénévole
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
  v_e  public.equipes;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.personnes where id = v_id;
  select * into v_c from public.personnes_coordonnees where personne_id = v_id;
  if v_p.statut = 'accepte' then select * into v_e from public.equipes where id = v_p.equipe_id; end if;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'benevole' and cible = v_id::text and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('prenom', v_p.prenom, 'nom', v_p.nom, 'statut', v_p.statut, 'statut_le', v_p.statut_le, 'depuis', v_p.cree_le,
                              'creneaux', v_p.creneaux, 'missions', v_p.missions, 'taille', v_p.taille, 'competences', v_p.competences,
                              'telephone', v_c.telephone, 'ville', v_c.ville),
    'equipe', case when v_e.id is null then null else jsonb_build_object('nom', v_e.nom, 'mission', v_e.mission, 'canal', v_e.canal,
              'responsable', (select r.prenom from public.personnes r where r.id = v_e.responsable_id)) end,
    'postes', case when v_p.statut <> 'accepte' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('nom', po.nom, 'jour', po.jour, 'debut', to_char(po.debut, 'HH24:MI'), 'fin', to_char(po.fin, 'HH24:MI'),
                                          'espace', po.espace, 'lieu', po.lieu, 'mission', po.mission, 'materiel', po.materiel, 'cle', po.cle,
                                          'equipe', (select e.nom from public.equipes e where e.id = po.equipe_id))
                       order by case po.jour when 'vendredi' then 1 when 'samedi' then 2 else 3 end, po.debut)
        from public.affectations a join public.postes po on po.id = a.poste_id where a.personne_id = v_id), '[]'::jsonb) end,
    'messages', droits.espace_fil('benevole', v_id::text));
end;
$$;

create or replace function public.benevole_profil(p_creneaux text[], p_taille text, p_telephone text, p_competences text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_tel text := nullif(btrim(coalesce(p_telephone, '')), '');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if 'dim_demontage' = any (coalesce(p_creneaux, '{}')) then
    raise exception 'Le démontage du dimanche n''est pas un créneau bénévole.' using errcode = '22023';
  end if;
  if v_tel is not null and v_tel !~ '^[0-9 +().-]{6,30}$' then raise exception 'Téléphone : chiffres seulement.' using errcode = '22023'; end if;
  if char_length(p_competences) > 500 or p_competences ~ '[<>]' then raise exception 'Compétences : 500 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'benevole'), true);
  update public.personnes set creneaux = coalesce(p_creneaux, '{}'), taille = nullif(btrim(coalesce(p_taille, '')), ''),
         competences = nullif(btrim(coalesce(p_competences, '')), '')
   where id = v_id;
  update public.personnes_coordonnees set telephone = v_tel where personne_id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 5. Espace presse
-- ===========================================================================
create or replace function public.presse_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e text := droits.mon_email_presse();
  v_d public.presse_demandes;
begin
  if v_e is null then return null; end if;
  select * into v_d from public.presse_demandes where email = v_e order by cree_le desc limit 1;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'presse' and cible = v_e and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('prenom', v_d.prenom, 'nom', v_d.nom, 'media', v_d.media, 'type_media', v_d.type_media, 'fonction', v_d.fonction,
                              'depuis', (select min(x.cree_le) from public.presse_demandes x where x.email = v_e)),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'objets', d.objets, 'sujet', d.sujet, 'interview_avec', d.interview_avec,
                                                              'echeance', d.echeance, 'accompagnants', d.accompagnants, 'statut', d.statut,
                                                              'statut_le', d.statut_le, 'cree_le', d.cree_le,
                                                              'places', (select i.places from public.invites i where i.id = d.invite_id))
                                           order by d.cree_le desc)
                            from public.presse_demandes d where d.email = v_e), '[]'::jsonb),
    'messages', droits.espace_fil('presse', v_e));
end;
$$;

create or replace function public.presse_espace_demander(p_objets text[], p_sujet text, p_interview_avec text default null,
                                                         p_echeance date default null, p_accompagnants integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e  text := droits.mon_email_presse();
  v_d  public.presse_demandes;
  v_s  text := btrim(coalesce(p_sujet, ''));
begin
  if v_e is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_objets is null or cardinality(p_objets) not between 1 and 4 or not (p_objets <@ droits.presse_objets_liste()) then
    raise exception 'Choisissez au moins une demande.' using errcode = '22023';
  end if;
  if char_length(v_s) not between 5 and 2000 or v_s ~ '[<>]' then raise exception 'Votre sujet : 5 à 2 000 caractères, sans < ni >.' using errcode = '22023'; end if;
  if char_length(p_interview_avec) > 300 or p_interview_avec ~ '[<>]' then raise exception 'Interview : 300 caractères au plus.' using errcode = '22023'; end if;
  if coalesce(p_accompagnants, 0) not between 0 and 3 then raise exception 'Accompagnants : 3 au plus.' using errcode = '22023'; end if;
  if p_echeance is not null and (p_echeance < current_date or p_echeance > date '2027-12-31') then
    raise exception 'Échéance : une date à venir.' using errcode = '22023';
  end if;
  if (select count(*) from public.presse_demandes d where d.email = v_e and d.statut = 'nouvelle') >= 5 then
    raise exception 'Cinq demandes attendent déjà notre réponse : écrivez-nous dans les échanges.' using errcode = '22023';
  end if;
  select * into v_d from public.presse_demandes where email = v_e order by cree_le desc limit 1;
  perform set_config('flore.presse_portail', 'oui', true);
  perform set_config('flore.qui', v_e, true);
  insert into public.presse_demandes (prenom, nom, email, telephone, media, type_media, fonction, objets, sujet, interview_avec,
                                      echeance, accompagnants, consentement_le, source)
  values (v_d.prenom, v_d.nom, v_e, v_d.telephone, v_d.media, v_d.type_media, v_d.fonction,
          array(select distinct o from unnest(p_objets) o), v_s, nullif(btrim(coalesce(p_interview_avec, '')), ''),
          p_echeance, case when 'accreditation' = any (p_objets) then coalesce(p_accompagnants, 0) else 0 end, now(), 'site');
  perform set_config('flore.presse_portail', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 6. Connexion : bénévoles et journalistes quand leur espace est ouvert
-- ===========================================================================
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
                       where c.email = v_email and p.type = 'benevole' and p.statut in ('candidat', 'en_attente', 'accepte'))
              and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.presse_demandes d where d.email = v_email and d.statut <> 'refusee')
              and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false))) then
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
-- 6 bis. Correctif : supprimer une invitation ou un média lié à une demande presse vide le lien (on delete set null)
-- au lieu d'être refusé par le contrôle des décisions.
-- ===========================================================================
create or replace function droits.presse_demandes_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.presse_portail', true), '') <> 'oui' then
      new.source := 'qg'; new.consentement_le := null;
    end if;
    new.statut := 'nouvelle'; new.statut_le := null; new.statut_par := null; new.media_id := null; new.invite_id := null;
    new.cree_le := now();
  elsif coalesce(current_setting('flore.presse_decider', true), '') <> 'oui' then
    if (new.statut, new.statut_le, new.statut_par) is distinct from (old.statut, old.statut_le, old.statut_par)
       or (new.media_id is distinct from old.media_id and new.media_id is not null)
       or (new.invite_id is distinct from old.invite_id and new.invite_id is not null) then
      raise exception 'La décision se prend par Accepter ou Refuser.' using errcode = '42501';
    end if;
    new.source := old.source; new.consentement_le := old.consentement_le; new.cree_le := old.cree_le;
  end if;
  new.email := lower(btrim(new.email));
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- ===========================================================================
-- 7. Droits
-- ===========================================================================
revoke execute on function droits.mon_benevole_id(), droits.mon_email_presse(), droits.espace_cible(text), droits.espace_fil(text, text),
  droits.espace_rubrique(text),
  public.espace_message_envoyer(text, text), public.espace_message_flore(text, text, text), public.espace_messages_lus(text, text),
  public.benevole_espace_lire(), public.benevole_profil(text[], text, text, text),
  public.presse_espace_lire(), public.presse_espace_demander(text[], text, text, date, integer)
  from public, anon;
revoke execute on function droits.espace_fil(text, text) from authenticated;
grant execute on function droits.mon_benevole_id(), droits.mon_email_presse(), droits.espace_cible(text), droits.espace_rubrique(text),
  public.espace_message_envoyer(text, text), public.espace_message_flore(text, text, text), public.espace_messages_lus(text, text),
  public.benevole_espace_lire(), public.benevole_profil(text[], text, text, text),
  public.presse_espace_lire(), public.presse_espace_demander(text[], text, text, date, integer)
  to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;

-- ======================================================================
-- 20261214200000_pack_digital_enrichi.sql
-- ======================================================================
-- FLORE 2027 · Pack Partenaire Digital enrichi (décision de Morgan du 13/12/2026) : 3 stories dédiées réparties jusqu'au
-- festival quelle que soit la date de signature (au lieu d'une tous les deux mois), un bilan chiffré après le festival,
-- la mention « Partenaire Digital FLORE 2027 » utilisable dans la communication de la marque. Livrables créés au paiement.
-- Seule partenaire_digital_agir change ; les packs déjà payés gardent leurs livrables. Aucune donnée ici (dépôt public).

create or replace function public.partenaire_digital_agir(p_id uuid, p_action text, p_lien text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text;
  v_d    public.partenaires_digital;
  v_p    uuid;
  v_slug text;
  v_base text;
  v_n    int := 0;
  v_m    date;
  v_liv  int := 0;
begin
  if not (public.peut('partenaires', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select * into v_d from public.partenaires_digital where id = p_id for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.digital_agir', 'oui', true);
  v_p := v_d.partenaire_id;

  if p_action = 'schar' then
    update public.partenaires_digital set schar_prevenu_le = current_date where id = p_id;

  elsif p_action = 'accepter' then
    if v_d.statut not in ('nouvelle', 'refusee') then raise exception 'Demande déjà acceptée.' using errcode = '22023'; end if;
    if v_d.categorie = 'alimentaire_sg' and (v_d.schar_prevenu_le is null or v_d.schar_prevenu_le > current_date - 14) then
      raise exception 'Marque d''aliments sans gluten : prévenez Schär par écrit et attendez 10 jours ouvrés avant d''accepter (contrat Schär).' using errcode = '23514';
    end if;
    if v_p is null then
      v_base := left(trim(both '-' from regexp_replace(lower(translate(v_d.marque, 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŒÆ',
                                                                         'aaaaaaceeeeiiiinooooouuuuyyoaAAAAAACEEEEIIIINOOOOOUUUUYOA')), '[^a-z0-9]+', '-', 'g')), 50);
      if v_base = '' then v_base := 'partenaire'; end if;
      v_slug := v_base;
      while exists (select 1 from public.partenaires where slug = v_slug) loop v_n := v_n + 1; v_slug := v_base || '-' || v_n; end loop;
      insert into public.partenaires (slug, nom, palier, formule, statut, contact_nom, contact_email, annonce_publique, note, donnees)
      values (v_slug, left(v_d.marque, 160), 'digital', 'Partenaire Digital', 'proposition', left(v_d.prenom || ' ' || v_d.nom, 160), v_d.email, false,
              'Demande du site (offre Partenaire Digital).',
              jsonb_build_object('demande_digital', v_d.id, 'site', v_d.site, 'instagram', v_d.instagram, 'categorie', v_d.categorie))
      returning id into v_p;
    else
      update public.partenaires set statut = 'proposition' where id = v_p and statut in ('decline', 'annule');
    end if;
    update public.partenaires_digital set statut = 'acceptee', statut_le = now(), statut_par = v_qui, partenaire_id = v_p where id = p_id;

  elsif p_action = 'lien' then
    if v_d.statut <> 'acceptee' then raise exception 'Acceptez la demande avant d''ajouter le lien de paiement.' using errcode = '22023'; end if;
    if p_lien is null or btrim(p_lien) !~ '^https://[^\s<>"]+$' or char_length(btrim(p_lien)) > 500 then
      raise exception 'Collez le lien de paiement de la facture Pennylane (il commence par https://).' using errcode = '22023';
    end if;
    update public.partenaires_digital set lien_paiement = btrim(p_lien) where id = p_id;

  elsif p_action = 'payee' then
    if v_d.statut <> 'acceptee' or v_p is null then raise exception 'Acceptez la demande d''abord.' using errcode = '22023'; end if;
    update public.partenaires set statut = 'signe', signe_le = current_date, montant_ht = 1000, palier = 'digital', formule = 'Partenaire Digital'
     where id = v_p;
    -- Les livrables du pack, datés jusqu'au festival (17 avril 2027)
    if not exists (select 1 from public.livrables where partenaire_id = v_p and code like 'digital-%') then
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-page', 'Logo et lien sur la page Partenaires du site', 'Site', current_date + 7, 1),
        (v_p, 'digital-post', 'Post d''annonce dédié sur Instagram', 'Instagram', current_date + 14, 2),
        (v_p, 'digital-une', 'Ajout à la story à la une des partenaires', 'Instagram', current_date + 14, 3),
        (v_p, 'digital-jeu', 'Jeu concours : 2 invitations à faire gagner', 'Instagram', least(date '2027-03-31', current_date + 60), 4);
      -- Bilan chiffré après le festival et mention « Partenaire Digital FLORE 2027 » (offre enrichie le 13/12/2026)
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-mention', 'Envoyer le visuel « Partenaire Digital FLORE 2027 » à utiliser dans sa communication', 'Marque', current_date + 7, 5),
        (v_p, 'digital-bilan', 'Bilan chiffré après le festival : vues et portée des publications', 'Bilan', date '2027-05-15', 30);
      v_liv := 6;
      -- 3 stories dédiées, réparties entre le paiement et le festival (quelle que soit la date de signature)
      for v_n in 1..3 loop
        v_m := least(date '2027-04-15', current_date + greatest(9, (date '2027-04-10' - current_date)) * v_n / 3);
        insert into public.livrables (partenaire_id, code, libelle, categorie, mois, echeance, ordre)
        values (v_p, 'digital-story-' || v_n, 'Story dédiée avec lien (' || v_n || ' sur 3)', 'Instagram', to_char(v_m, 'YYYY-MM'), v_m, 10 + v_n);
      end loop;
      v_liv := 9;
    end if;
    -- Sa ligne de recette au BP (Recette · Partenaires), une par marque ; le montant suit ensuite partenaires_vers_budget
    select slug into v_slug from public.partenaires where id = v_p;
    if not exists (select 1 from public.budget_lignes where source = 'partenaires' and donnees ->> 'partenaire' = v_slug) then
      v_n := 1;
      while exists (select 1 from public.budget_lignes where code = 'PD' || v_n) loop v_n := v_n + 1; end loop;
      insert into public.budget_lignes (code, bloc, categorie, poste, pu_ht, tva, q_objectif, source, donnees, ordre)
      values ('PD' || v_n, 'Recette', 'Partenaires',
              left(v_d.marque || ', Partenaire Digital (payé le ' || to_char(current_date, 'DD/MM/YYYY') || ')', 400), 1000, 0.2, 1, 'partenaires',
              jsonb_build_object('partenaire', v_slug, 'nom', left(v_d.marque, 160) || ' · Partenaire Digital (payé)', 'formule', '', 'adulte', 0, 'tva_2026', 0),
              coalesce((select max(ordre) from public.budget_lignes where bloc = 'Recette' and categorie = 'Partenaires'), 20) + 1);
    end if;
    update public.partenaires_digital set statut = 'payee', statut_le = now(), statut_par = v_qui, paye_le = current_date where id = p_id;

  elsif p_action = 'refuser' then
    if v_d.statut = 'payee' then raise exception 'Une demande payée ne se refuse pas ici.' using errcode = '22023'; end if;
    if v_p is not null then update public.partenaires set statut = 'decline' where id = v_p and statut <> 'signe'; end if;
    update public.partenaires_digital set statut = 'refusee', statut_le = now(), statut_par = v_qui where id = p_id;

  elsif p_action = 'rouvrir' then
    if v_d.statut <> 'refusee' then raise exception 'Seule une demande refusée se rouvre.' using errcode = '22023'; end if;
    update public.partenaires_digital set statut = 'nouvelle', statut_le = now(), statut_par = v_qui where id = p_id;
  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.digital_agir', '', true);
  select * into v_d from public.partenaires_digital where id = p_id;
  return jsonb_build_object('id', v_d.id, 'statut', v_d.statut, 'partenaire_id', v_d.partenaire_id, 'schar_prevenu_le', v_d.schar_prevenu_le,
                            'lien_paiement', v_d.lien_paiement, 'paye_le', v_d.paye_le, 'livrables_crees', v_liv);
end;
$$;

revoke execute on function public.partenaire_digital_agir(uuid, text, text) from public, anon;
grant execute on function public.partenaire_digital_agir(uuid, text, text) to authenticated;

-- ======================================================================
-- 20261214210000_espaces_apres_validation.sql
-- ======================================================================
-- FLORE 2027 · Espaces bénévole et presse : accès seulement après validation (règle de Morgan du 13/12/2026 : « l'accès
-- à leur espace n'est pas dispo tant qu'on ne les valide pas »). Un bénévole se connecte une fois accepté (plus en
-- candidat ni en attente) ; un journaliste une fois une de ses demandes acceptée ou traitée (plus en attente).
-- Même règle que le Club Influence (membre accepté), les partenaires et les exposants (accès ouvert par FLORE).

create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and p.type = 'benevole' and p.statut = 'accepte'
     and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false)
   limit 1
$$;

create or replace function droits.mon_email_presse()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte()
   where public.email_connecte() is not null
     and exists (select 1 from public.presse_demandes d where d.email = public.email_connecte() and d.statut in ('acceptee', 'traitee'))
     and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false)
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
                       where c.email = v_email and p.type = 'benevole' and p.statut = 'accepte')
              and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.presse_demandes d where d.email = v_email and d.statut in ('acceptee', 'traitee'))
              and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false))) then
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

revoke execute on function droits.mon_benevole_id(), droits.mon_email_presse() from public, anon;
grant execute on function droits.mon_benevole_id(), droits.mon_email_presse() to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;

-- ======================================================================
-- 20261215000000_membres_fiche_dispos.sql
-- ======================================================================
-- FLORE 2027 · L'espace de chaque membre de l'équipe (demande de Morgan du 13/12/2026) : « comme ce sont des membres
-- bénévoles ou comité, il faut qu'ils puissent avoir leur espace avec une fiche complète d'eux, photo, âge, droit
-- d'autorisation, leur convention signée pour protéger l'asso, leur calendrier et horaires de dispo qui créent de facto
-- des personnes disponibles ou pas sur les créneaux voulus ».
--
--   1. L'espace s'ouvre à toute personne acceptée de l'équipe (bénévole, comité, bureau, production), plus seulement
--      aux bénévoles. Même interrupteur (parametres.benevole_espace_ouvert, fermé par défaut), même validation.
--   2. Fiche complète (personnes_profils) : date de naissance (l'âge et la majorité se calculent), personne à prévenir,
--      régime et allergies, droit à l'image signé et daté, convention d'engagement bénévole signée (version, date,
--      nom tapé, et le nom d'un parent pour un mineur).
--   3. Disponibilités en calendrier (personnes_dispos) : des plages datées, jusqu'au samedi 17 avril (le démontage
--      du dimanche n'est pas un créneau bénévole). Elles recalculent d'office les créneaux du festival de la personne,
--      et la base dit pour chaque mission qui est disponible, déjà pris ailleurs ou hors de ses disponibilités.
--   4. Photo : la personne dépose la sienne dans son propre dossier du stockage privé « personnes ».
--
-- Sécurité par la base : la personne ne lit et n'écrit que sa fiche, par des fonctions. Rien pour anon.

-- ===========================================================================
-- 1. Réglages et colonnes
-- ===========================================================================
alter table public.parametres
  add column if not exists convention_benevole_version int not null default 1 check (convention_benevole_version between 1 and 99);

alter table public.personnes_profils
  add column if not exists date_naissance       date check (date_naissance is null or date_naissance between date '1920-01-01' and date '2015-12-31'),
  add column if not exists urgence_nom          text check (char_length(urgence_nom) <= 120),
  add column if not exists urgence_tel          text check (char_length(urgence_tel) <= 30),
  add column if not exists regime               text check (char_length(regime) <= 200),
  add column if not exists allergies            text check (char_length(allergies) <= 300),
  add column if not exists image_signee_le      timestamptz,
  add column if not exists convention_version   int check (convention_version is null or convention_version between 1 and 99),
  add column if not exists convention_signee_le timestamptz,
  add column if not exists convention_nom       text check (char_length(convention_nom) <= 160),
  add column if not exists convention_parent    text check (char_length(convention_parent) <= 160);

-- ===========================================================================
-- 2. Disponibilités en calendrier
-- ===========================================================================
create table public.personnes_dispos (
  id          uuid primary key default gen_random_uuid(),
  personne_id uuid not null references public.personnes (id) on delete cascade,
  jour        date not null check (jour between date '2026-12-01' and date '2027-04-17'),
  debut       time not null,
  fin         time not null,                                   -- 00:00 : jusqu'à minuit
  note        text check (char_length(note) <= 200),
  cree_le     timestamptz not null default now(),
  check (debut <> fin),
  check (fin = time '00:00' or fin > debut)
);
create index personnes_dispos_personne on public.personnes_dispos (personne_id, jour);

alter table public.personnes_dispos enable row level security;
create policy personnes_dispos_lecture on public.personnes_dispos for select to authenticated
  using ((select public.peut('equipes', 'lecture')));
create policy personnes_dispos_ajout on public.personnes_dispos for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_dispos_suppr on public.personnes_dispos for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));
revoke all on table public.personnes_dispos from public, anon, authenticated;
grant select, insert, delete on public.personnes_dispos to authenticated;
grant all on public.personnes_dispos to service_role;

-- Une plage datée sur l'échelle des missions (minutes depuis le vendredi 16 avril 2027 à 0 h, comme droits.equipes_plage)
create or replace function droits.dispo_plage(p_jour date, p_debut time, p_fin time)
returns int4range
language sql
immutable
set search_path = ''
as $$
  select int4range(x.o + x.d, x.o + x.f)
    from (select (p_jour - date '2027-04-16') * 1440 as o,
                 (extract(epoch from p_debut) / 60)::int as d,
                 (extract(epoch from p_fin) / 60)::int + case when p_fin <= p_debut then 1440 else 0 end as f) x
$$;

-- Les créneaux du festival se déduisent du calendrier : vendredi (installation), samedi matin (avant 13 h),
-- après-midi (13 h à 18 h), soir (après 18 h)
create or replace function droits.dispos_vers_creneaux()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p uuid := coalesce(new.personne_id, old.personne_id);
  v_c text[];
begin
  select array_remove(array[
           case when bool_or(d.jour = date '2027-04-16') then 'ven_installation' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 480, 1440 + 780)) then 'sam_matin' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 780, 1440 + 1080)) then 'sam_apres_midi' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 1080, 2880)) then 'sam_soir' end], null)
    into v_c
    from public.personnes_dispos d where d.personne_id = v_p and d.jour >= date '2027-04-16';
  perform set_config('flore.qui', coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'), true);
  update public.personnes set creneaux = coalesce(v_c, '{}') where id = v_p and creneaux is distinct from coalesce(v_c, '{}');
  return null;
end;
$$;
create trigger personnes_dispos_creneaux after insert or delete on public.personnes_dispos
  for each row execute function droits.dispos_vers_creneaux();

-- Hors des disponibilités ? Avec un calendrier du festival : aucune plage ne couvre toute la mission. Sans : les créneaux.
create or replace function droits.hors_dispos(p_personne uuid, p_jour text, p_debut time, p_fin time)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.personnes_dispos d where d.personne_id = p_personne and d.jour >= date '2027-04-16')
      then not exists (select 1 from public.personnes_dispos d where d.personne_id = p_personne
                          and droits.dispo_plage(d.jour, d.debut, d.fin) @> droits.equipes_plage(p_jour, p_debut, p_fin))
    else not coalesce((select p.creneaux from public.personnes p where p.id = p_personne)
                      && (select array_agg(c) from unnest(droits.equipes_creneaux_liste()) c
                           where droits.equipes_plage(p_jour, p_debut, p_fin) && case c
                             when 'ven_installation' then int4range(0, 1440)
                             when 'sam_matin' then int4range(1440 + 480, 1440 + 780)
                             when 'sam_apres_midi' then int4range(1440 + 780, 1440 + 1080)
                             when 'sam_soir' then int4range(1440 + 1080, 2880)
                             else int4range(2880, 4320) end), false)
  end
$$;

-- ===========================================================================
-- 3. Qui peut se connecter : toute personne acceptée de l'équipe
-- ===========================================================================
create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and p.statut = 'accepte'
     and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false)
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
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
                       where c.email = v_email and p.statut = 'accepte')
              and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.presse_demandes d where d.email = v_email and d.statut in ('acceptee', 'traitee'))
              and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false))) then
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
-- 4. Photo : chacun dépose la sienne dans profils/<son id>/
-- ===========================================================================
create policy "flore_personnes_membre_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils'
         and (storage.foldername(name))[2] = (select droits.mon_benevole_id())::text);
create policy "flore_personnes_membre_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils'
              and (storage.foldername(name))[2] = (select droits.mon_benevole_id())::text);

-- ===========================================================================
-- 5. L'espace : lire sa fiche complète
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
begin
  if v_id is null then return null; end if;
  select * into v_p from public.personnes where id = v_id;
  select * into v_c from public.personnes_coordonnees where personne_id = v_id;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  select * into v_e from public.equipes where id = v_p.equipe_id;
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
                                'image_instagram', v_f.image_instagram, 'image_signee_le', v_f.image_signee_le),
    'convention', jsonb_build_object('version', (select x.convention_benevole_version from public.parametres x limit 1),
                                     'signee_version', v_f.convention_version, 'signee_le', v_f.convention_signee_le,
                                     'nom', v_f.convention_nom, 'parent', v_f.convention_parent),
    'dispos', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour, 'debut', to_char(d.debut, 'HH24:MI'), 'fin', to_char(d.fin, 'HH24:MI'), 'note', d.note)
                                         order by d.jour, d.debut)
                          from public.personnes_dispos d where d.personne_id = v_id), '[]'::jsonb),
    'equipe', case when v_e.id is null then null else jsonb_build_object('nom', v_e.nom, 'mission', v_e.mission, 'canal', v_e.canal,
              'responsable', (select r.prenom from public.personnes r where r.id = v_e.responsable_id)) end,
    'postes', coalesce((
      select jsonb_agg(jsonb_build_object('nom', po.nom, 'jour', po.jour, 'debut', to_char(po.debut, 'HH24:MI'), 'fin', to_char(po.fin, 'HH24:MI'),
                                          'espace', po.espace, 'lieu', po.lieu, 'mission', po.mission, 'materiel', po.materiel, 'cle', po.cle,
                                          'equipe', (select e.nom from public.equipes e where e.id = po.equipe_id),
                                          'hors', droits.hors_dispos(v_id, po.jour, po.debut, po.fin))
                       order by case po.jour when 'vendredi' then 1 when 'samedi' then 2 else 3 end, po.debut)
        from public.affectations a join public.postes po on po.id = a.poste_id where a.personne_id = v_id), '[]'::jsonb),
    'messages', droits.espace_fil('benevole', v_id::text));
end;
$$;

-- ===========================================================================
-- 6. L'espace : compléter sa fiche
-- ===========================================================================
create or replace function droits.texte_court(p_t text, p_max int, p_libelle text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare v text := nullif(btrim(coalesce(p_t, '')), '');
begin
  if v is not null and (char_length(v) > p_max or v ~ '[<>]') then
    raise exception '% : % caractères au plus, sans < ni >.', p_libelle, p_max using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public.membre_fiche(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_benevole_id();
  v_tel text := droits.texte_court(p ->> 'telephone', 30, 'Téléphone');
  v_urt text := droits.texte_court(p ->> 'urgence_tel', 30, 'Téléphone à prévenir');
  v_nai date;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Fiche illisible.' using errcode = '22023'; end if;
  if v_tel is not null and v_tel !~ '^[0-9 +().-]{6,30}$' then raise exception 'Téléphone : chiffres seulement.' using errcode = '22023'; end if;
  if v_urt is not null and v_urt !~ '^[0-9 +().-]{6,30}$' then raise exception 'Téléphone à prévenir : chiffres seulement.' using errcode = '22023'; end if;
  begin v_nai := nullif(p ->> 'date_naissance', '')::date;
  exception when others then raise exception 'Date de naissance illisible.' using errcode = '22023'; end;
  if v_nai is not null and v_nai not between date '1920-01-01' and date '2015-12-31' then
    raise exception 'Date de naissance improbable.' using errcode = '22023';
  end if;
  if nullif(p ->> 'taille', '') is not null and p ->> 'taille' not in ('XS', 'S', 'M', 'L', 'XL', 'XXL') then
    raise exception 'Taille inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  update public.personnes
     set taille = nullif(p ->> 'taille', ''),
         competences = droits.texte_court(p ->> 'competences', 500, 'Compétences'),
         majeur = case when v_nai is null then majeur else v_nai <= date '2009-04-16' end
   where id = v_id;
  update public.personnes_coordonnees
     set telephone = v_tel, ville = droits.texte_court(p ->> 'ville', 80, 'Ville')
   where personne_id = v_id;
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils
     set date_naissance = v_nai,
         age = case when v_nai is null then age else extract(year from age(date '2027-04-17', v_nai))::smallint end,
         urgence_nom = droits.texte_court(p ->> 'urgence_nom', 120, 'Personne à prévenir'),
         urgence_tel = v_urt,
         regime = droits.texte_court(p ->> 'regime', 200, 'Régime'),
         allergies = droits.texte_court(p ->> 'allergies', 300, 'Allergies'),
         instagram = droits.texte_court(p ->> 'instagram', 200, 'Instagram')
   where personne_id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Droit à l'image : chaque usage coché ou non, signé et daté
create or replace function public.membre_image(p_nom boolean, p_photo boolean, p_metier boolean, p_instagram boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid := droits.mon_benevole_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_nom is null or p_photo is null or p_metier is null or p_instagram is null then
    raise exception 'Répondez oui ou non à chaque usage.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils
     set image_nom = p_nom, image_photo = p_photo, image_metier = p_metier, image_instagram = p_instagram, image_signee_le = now()
   where personne_id = v_id;
  return jsonb_build_object('ok', true, 'signee_le', now());
end;
$$;

-- Convention d'engagement bénévole : la version en vigueur, le nom tapé, la date ; un mineur la fait signer par un parent
create or replace function public.membre_convention_signer(p_version int, p_nom text, p_parent text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_benevole_id();
  v_f   public.personnes_profils;
  v_nom text := droits.texte_court(p_nom, 160, 'Nom');
  v_par text := droits.texte_court(p_parent, 160, 'Nom du parent');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_version is distinct from (select x.convention_benevole_version from public.parametres x limit 1) then
    raise exception 'La convention a changé : rechargez la page pour lire la nouvelle version.' using errcode = '22023';
  end if;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  if v_f.date_naissance is null then
    raise exception 'Indiquez d''abord votre date de naissance dans Ma fiche.' using errcode = '22023';
  end if;
  if v_nom is null or char_length(v_nom) < 3 then raise exception 'Tapez votre prénom et votre nom pour signer.' using errcode = '22023'; end if;
  if v_f.date_naissance > date '2009-04-16' and (v_par is null or char_length(v_par) < 3) then
    raise exception 'Mineur le jour du festival : un parent signe avec vous (son prénom et son nom).' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  update public.personnes_profils
     set convention_version = p_version, convention_signee_le = now(), convention_nom = v_nom,
         convention_parent = case when v_f.date_naissance > date '2009-04-16' then v_par end
   where personne_id = v_id;
  return jsonb_build_object('ok', true, 'signee_le', now());
end;
$$;

-- Calendrier : la liste complète remplace l'ancienne (plages datées, jusqu'au samedi 17 avril minuit)
create or replace function public.membre_dispos(p_dispos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_x  jsonb;
  v_j  date; v_d time; v_f time;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if jsonb_typeof(p_dispos) is distinct from 'array' or jsonb_array_length(p_dispos) > 120 then
    raise exception 'Calendrier illisible (120 plages au plus).' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  delete from public.personnes_dispos where personne_id = v_id;
  for v_x in select * from jsonb_array_elements(p_dispos) loop
    begin
      v_j := (v_x ->> 'jour')::date; v_d := (v_x ->> 'debut')::time; v_f := (v_x ->> 'fin')::time;
    exception when others then raise exception 'Une plage est illisible.' using errcode = '22023'; end;
    if v_j is null or v_d is null or v_f is null then raise exception 'Une plage est incomplète.' using errcode = '22023'; end if;
    if v_j > date '2027-04-17' then
      raise exception 'Après le samedi 17 avril : le démontage du dimanche n''est pas un créneau bénévole.' using errcode = '22023';
    end if;
    if v_j < current_date then continue; end if;   -- une date passée ne sert plus
    if not (v_f = time '00:00' or v_f > v_d) then raise exception 'Le %, la fin doit suivre le début.', to_char(v_j, 'DD/MM') using errcode = '22023'; end if;
    insert into public.personnes_dispos (personne_id, jour, debut, fin, note)
    values (v_id, v_j, v_d, v_f, droits.texte_court(v_x ->> 'note', 200, 'Note'));
  end loop;
  return jsonb_build_object('ok', true, 'creneaux', (select creneaux from public.personnes where id = v_id));
end;
$$;

-- Photo déposée dans son dossier : la base vérifie le chemin et la présence du fichier
create or replace function public.membre_photo(p_chemin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid := droits.mon_benevole_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_chemin is null or p_chemin !~ ('^profils/' || v_id::text || '/[A-Za-z0-9._-]{1,120}$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'personnes' and o.name = p_chemin) then
    raise exception 'Photo introuvable.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils set photo_path = p_chemin where personne_id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 7. Le QG : qui est disponible pour une mission
-- ===========================================================================
create or replace function public.equipes_disponibles(p_poste uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_po public.postes;
begin
  if not droits.peut('equipes', 'lecture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_po from public.postes where id = p_poste;
  if not found then raise exception 'Poste introuvable.'; end if;
  return coalesce((
    select jsonb_object_agg(p.id, case
      when exists (select 1 from public.affectations a where a.poste_id = p_poste and a.personne_id = p.id) then 'place'
      when exists (select 1 from public.affectations a join public.postes o on o.id = a.poste_id
                    where a.personne_id = p.id and o.id <> p_poste
                      and droits.equipes_plage(o.jour, o.debut, o.fin) && droits.equipes_plage(v_po.jour, v_po.debut, v_po.fin)) then 'occupe'
      when cardinality(p.creneaux) = 0 and not exists (select 1 from public.personnes_dispos d where d.personne_id = p.id) then 'inconnu'
      when droits.hors_dispos(p.id, v_po.jour, v_po.debut, v_po.fin) then 'hors'
      else 'dispo' end)
      from public.personnes p where p.statut = 'accepte'), '{}'::jsonb);
end;
$$;

-- Le placement signale « hors disponibilités » d'après le calendrier quand il existe
create or replace function public.equipes_affecter(p_poste uuid, p_personne uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := droits.equipes_ecrire();
  v_po      public.postes;
  v_p       public.personnes;
  v_a       public.affectations;
  v_n       int;
  v_deja    boolean := false;
  v_conflit record;
begin
  perform droits.equipes_apres_reprise();
  select * into v_po from public.postes where id = p_poste for update;
  if not found then raise exception 'Poste introuvable.'; end if;
  select * into v_p from public.personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable.'; end if;

  select * into v_a from public.affectations where poste_id = p_poste and personne_id = p_personne;
  if found then
    v_deja := true;
  else
    if v_p.statut in ('refuse', 'retire') then
      raise exception 'Cette personne est refusée ou retirée : elle ne peut pas être placée.' using errcode = '23514';
    end if;
    if not droits.personne_active(v_p.statut) then
      raise exception 'Acceptez d''abord cette candidature.' using errcode = '23514';
    end if;
    select count(*) into v_n from public.affectations where poste_id = p_poste;
    if v_n >= v_po.besoin then
      raise exception 'Poste complet (% sur %) : augmentez le besoin pour ajouter quelqu''un.', v_n, v_po.besoin using errcode = '23514';
    end if;
    select po.nom, po.jour, po.debut, po.fin into v_conflit
      from public.affectations af
      join public.postes po on po.id = af.poste_id
     where af.personne_id = p_personne
       and droits.equipes_plage(po.jour, po.debut, po.fin) && droits.equipes_plage(v_po.jour, v_po.debut, v_po.fin)
     order by po.jour, po.debut
     limit 1;
    if found then
      raise exception 'Cette personne est déjà sur « % » à ce moment-là (%, % à %).',
        v_conflit.nom, v_conflit.jour, to_char(v_conflit.debut, 'HH24:MI'), to_char(v_conflit.fin, 'HH24:MI')
        using errcode = '23514';
    end if;
    perform set_config('flore.qui', v_qui, true);
    insert into public.affectations (poste_id, personne_id, cree_par) values (p_poste, p_personne, v_qui) returning * into v_a;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'cree_le', v_a.cree_le, 'cree_par', v_a.cree_par, 'deja', v_deja,
                            'hors_creneaux', droits.hors_dispos(p_personne, v_po.jour, v_po.debut, v_po.fin),
                            'places', (select count(*) from public.affectations x where x.poste_id = p_poste),
                            'besoin', v_po.besoin);
end;
$$;

-- ===========================================================================
-- 8. Droits d'exécution
-- ===========================================================================
revoke execute on function droits.dispo_plage(date, time, time), droits.dispos_vers_creneaux(),
  droits.hors_dispos(uuid, text, time, time), droits.texte_court(text, int, text) from public, anon, authenticated;
revoke execute on function droits.mon_benevole_id() from public, anon;
grant execute on function droits.mon_benevole_id() to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
revoke execute on function public.benevole_espace_lire(), public.membre_fiche(jsonb), public.membre_image(boolean, boolean, boolean, boolean),
  public.membre_convention_signer(int, text, text), public.membre_dispos(jsonb), public.membre_photo(text),
  public.equipes_disponibles(uuid), public.equipes_affecter(uuid, uuid) from public, anon;
grant execute on function public.benevole_espace_lire(), public.membre_fiche(jsonb), public.membre_image(boolean, boolean, boolean, boolean),
  public.membre_convention_signer(int, text, text), public.membre_dispos(jsonb), public.membre_photo(text),
  public.equipes_disponibles(uuid), public.equipes_affecter(uuid, uuid) to authenticated;

-- ======================================================================
-- 20261215010000_demandes_acces.sql
-- ======================================================================
-- FLORE 2027 · Un seul circuit d'accès pour tous les espaces (demande de Morgan du 13/12/2026) : « sur la page,
-- une fenêtre pour mettre son mail pour ouvrir le compte, ensuite on le reçoit sur le dash, on valide et ça envoie le
-- code ; pareil pour tout le système, avec la même logique ».
--
--   demandes_acces           la demande laissée sur la page de connexion d'un espace (exposant, partenaire, équipe)
--                            quand l'adresse n'a pas encore d'accès. Le Club Influence et la presse gardent leur
--                            candidature, plus riche, qui suit la même logique (valider puis envoyer le code).
--   espace_acces_demander()         exécutable par anon seulement quand Morgan ouvre les demandes (parametres.demandes_acces_ouvertes,
--                            fermé par défaut) ; ne dit jamais si une adresse est connue.
--   espace_acces_valider()          ouvre l'accès : crée ou complète la structure exposant, ajoute l'adresse au partenaire choisi,
--                            ou crée la personne acceptée dans l'équipe. Le code part ensuite du Dashboard, d'un clic.
--   espace_acces_refuser()          classe la demande, sans rien envoyer.
--
-- Sécurité par la base : chaque rubrique ne lit et ne traite que les demandes de son espace.

alter table public.parametres add column if not exists demandes_acces_ouvertes boolean not null default false;
comment on column public.parametres.demandes_acces_ouvertes is
  'Vrai : les pages de connexion des espaces acceptent les demandes d''accès (espace_acces_demander ouverte aux visiteurs). Faux par défaut.';

create table public.demandes_acces (
  id         uuid primary key default gen_random_uuid(),
  espace     text not null check (espace in ('exposant', 'partenaire', 'equipe')),
  email      text not null check (email = lower(email) and char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  prenom     text check (char_length(prenom) <= 80),
  nom        text check (char_length(nom) <= 80),
  structure  text check (char_length(structure) <= 160),
  message    text check (char_length(message) <= 1000),
  statut     text not null default 'nouvelle' check (statut in ('nouvelle', 'validee', 'refusee')),
  cible      uuid,                                   -- exposant, partenaire ou personne ouverte à la validation
  traite_le  timestamptz,
  traite_par text check (char_length(traite_par) <= 200),
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index demandes_acces_statut on public.demandes_acces (statut, cree_le desc);
create unique index demandes_acces_une_en_cours on public.demandes_acces (espace, email) where statut = 'nouvelle';

create or replace function droits.acces_rubrique(p_espace text)
returns text language sql immutable set search_path = ''
as $$ select case p_espace when 'exposant' then 'exposants' when 'partenaire' then 'partenaires' when 'equipe' then 'equipes' end $$;

alter table public.demandes_acces enable row level security;
create policy demandes_acces_lecture on public.demandes_acces for select to authenticated
  using ((select droits.peut(droits.acces_rubrique(espace), 'lecture')));
revoke all on table public.demandes_acces from public, anon, authenticated;
grant select on public.demandes_acces to authenticated;
grant all on public.demandes_acces to service_role;

-- Ouvrir ou fermer la demande publique avec l'interrupteur
create or replace function droits.demandes_acces_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.demandes_acces_ouvertes then
    grant execute on function public.espace_acces_demander(text, text, text, text, text, text) to anon;
  else
    revoke execute on function public.espace_acces_demander(text, text, text, text, text, text) from anon;
  end if;
  return null;
end;
$$;

-- La demande publique : toujours la même réponse, que l'adresse soit connue ou non
create or replace function public.espace_acces_demander(p_espace text, p_email text, p_prenom text default null, p_nom text default null,
                                                 p_structure text default null, p_message text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e text := lower(btrim(coalesce(p_email, '')));
begin
  if not coalesce((select x.demandes_acces_ouvertes from public.parametres x limit 1), false) then
    raise exception 'Les demandes d''accès ne sont pas encore ouvertes : écrivez-nous à contact@flore-festival.fr.' using errcode = '42501';
  end if;
  if p_espace is null or p_espace not in ('exposant', 'partenaire', 'equipe') then raise exception 'Espace inconnu.' using errcode = '22023'; end if;
  if char_length(v_e) > 200 or v_e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail illisible.' using errcode = '22023'; end if;
  if (select count(*) from public.demandes_acces d where d.cree_le > now() - interval '1 hour') >= 60 then
    raise exception 'Beaucoup de demandes en ce moment : réessayez dans une heure ou écrivez à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.demandes_acces (espace, email, prenom, nom, structure, message)
  values (p_espace, v_e, droits.texte_court(p_prenom, 80, 'Prénom'), droits.texte_court(p_nom, 80, 'Nom'),
          droits.texte_court(p_structure, 160, 'Structure'), droits.texte_court(p_message, 1000, 'Message'))
  on conflict (espace, email) where statut = 'nouvelle' do update
    set prenom = coalesce(excluded.prenom, public.demandes_acces.prenom), nom = coalesce(excluded.nom, public.demandes_acces.nom),
        structure = coalesce(excluded.structure, public.demandes_acces.structure), message = coalesce(excluded.message, public.demandes_acces.message),
        maj_le = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- Nom court unique pour une nouvelle structure exposant
create or replace function droits.slug_libre(p_texte text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v text := regexp_replace(regexp_replace(lower(translate(coalesce(p_texte, ''),
              'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ', 'aaaaaaceeeeiiiinooooouuuuyyoeaaaaaaceeeeiiiinooooouuuuy')), '[^a-z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g');
  v_s text;
  n int := 1;
begin
  v := left(coalesce(nullif(v, ''), 'exposant'), 50);
  v := regexp_replace(v, '-+$', '');
  v_s := v;
  while exists (select 1 from public.exposants e where e.slug = v_s) loop
    n := n + 1; v_s := v || '-' || n;
  end loop;
  return v_s;
end;
$$;

-- Valider : ouvrir l'accès (le code part ensuite du Dashboard)
create or replace function public.espace_acces_valider(p_demande uuid, p_cible uuid default null, p_type text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d   public.demandes_acces;
  v_qui text := coalesce(public.email_connecte(), 'claude');
  v_id  uuid := p_cible;
  v_nom text;
  v_ouvert boolean := true;
begin
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  if not droits.peut(droits.acces_rubrique(v_d.espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_d.statut <> 'nouvelle' then raise exception 'Cette demande est déjà traitée.' using errcode = '22023'; end if;
  v_nom := nullif(btrim(concat_ws(' ', v_d.prenom, v_d.nom)), '');
  perform set_config('flore.qui', v_qui, true);

  if v_d.espace = 'exposant' then
    if v_id is null then
      insert into public.exposants (slug, nom_affiche, responsable, responsable_prenom, email, emails_acces, acces_ouvert, etape, note_interne)
      values (droits.slug_libre(coalesce(v_d.structure, v_nom, split_part(v_d.email, '@', 1))), coalesce(v_d.structure, v_nom, v_d.email), v_nom, v_d.prenom,
              v_d.email, array[v_d.email], true, 'prospect', case when v_d.message is not null then 'Demande d''accès : ' || v_d.message end)
      returning id into v_id;
    else
      if (select cardinality(x.emails_acces) from public.exposants x where x.id = v_id) >= 3
         and not exists (select 1 from public.exposants x where x.id = v_id and v_d.email = any (x.emails_acces)) then
        raise exception 'Cette structure a déjà 3 adresses : retirez-en une dans sa fiche.' using errcode = '22023';
      end if;
      update public.exposants
         set emails_acces = case when v_d.email = any (emails_acces) then emails_acces else emails_acces || v_d.email end, acces_ouvert = true
       where id = v_id;
      if not found then raise exception 'Structure introuvable.'; end if;
    end if;
  elsif v_d.espace = 'partenaire' then
    if not public.est_admin_complet() then
      raise exception 'Seul l''administrateur ouvre l''espace d''un partenaire.' using errcode = '42501';
    end if;
    if v_id is null then raise exception 'Choisissez le partenaire à qui donner cet accès.' using errcode = '22023'; end if;
    if (select cardinality(x.emails_acces) from public.partenaires x where x.id = v_id) >= 5
       and not exists (select 1 from public.partenaires x where x.id = v_id and v_d.email = any (x.emails_acces)) then
      raise exception 'Ce partenaire a déjà 5 adresses : retirez-en une dans sa fiche.' using errcode = '22023';
    end if;
    update public.partenaires
       set emails_acces = case when v_d.email = any (emails_acces) then emails_acces else emails_acces || v_d.email end, acces_ouvert = true
     where id = v_id;
    if not found then raise exception 'Partenaire introuvable.'; end if;
  else
    if coalesce(p_type, 'benevole') not in ('benevole', 'comite', 'bureau', 'pro') then raise exception 'Profil inconnu.' using errcode = '22023'; end if;
    select c.personne_id into v_id from public.personnes_coordonnees c where c.email = v_d.email;
    if v_id is not null then
      if (select p.statut from public.personnes p where p.id = v_id) <> 'accepte' then
        raise exception 'Cette adresse a déjà une candidature : acceptez-la dans l''Organigramme.' using errcode = '22023';
      end if;
    else
      insert into public.personnes (prenom, nom, type, statut, source)
      values (coalesce(v_d.prenom, split_part(v_d.email, '@', 1)), v_d.nom, coalesce(p_type, 'benevole'), 'accepte', 'qg') returning id into v_id;
      insert into public.personnes_coordonnees (personne_id, email) values (v_id, v_d.email);
    end if;
    v_ouvert := coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false);
  end if;

  update public.demandes_acces set statut = 'validee', cible = v_id, traite_le = now(), traite_par = v_qui, maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true, 'email', v_d.email, 'espace', v_d.espace, 'cible', v_id, 'espace_ouvert', v_ouvert);
end;
$$;

create or replace function public.espace_acces_refuser(p_demande uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_d public.demandes_acces;
begin
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  if not droits.peut(droits.acces_rubrique(v_d.espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  update public.demandes_acces set statut = 'refusee', traite_le = now(), traite_par = coalesce(public.email_connecte(), 'claude'), maj_le = now()
   where id = p_demande and statut = 'nouvelle';
  return jsonb_build_object('ok', true);
end;
$$;

create trigger parametres_demandes_acces_interrupteur after update of demandes_acces_ouvertes on public.parametres
  for each row when (old.demandes_acces_ouvertes is distinct from new.demandes_acces_ouvertes)
  execute function droits.demandes_acces_interrupteur();

revoke execute on function droits.acces_rubrique(text), droits.demandes_acces_interrupteur(), droits.slug_libre(text),
  public.espace_acces_demander(text, text, text, text, text, text), public.espace_acces_valider(uuid, uuid, text), public.espace_acces_refuser(uuid)
  from public, anon;
revoke execute on function droits.demandes_acces_interrupteur(), droits.slug_libre(text) from authenticated;
grant execute on function droits.acces_rubrique(text) to authenticated;
grant execute on function public.espace_acces_demander(text, text, text, text, text, text), public.espace_acces_valider(uuid, uuid, text), public.espace_acces_refuser(uuid)
  to authenticated;

