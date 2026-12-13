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
