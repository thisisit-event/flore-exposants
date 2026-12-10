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
