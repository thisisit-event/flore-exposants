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
