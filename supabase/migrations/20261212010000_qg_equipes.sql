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
