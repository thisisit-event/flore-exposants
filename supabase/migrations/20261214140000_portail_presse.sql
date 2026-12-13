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
