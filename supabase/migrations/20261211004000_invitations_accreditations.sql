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
