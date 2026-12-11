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
