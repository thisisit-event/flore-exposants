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
