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

