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
