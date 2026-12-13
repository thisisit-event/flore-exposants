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
