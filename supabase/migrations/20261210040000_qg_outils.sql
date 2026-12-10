-- FLORE 2027 · QG admin.flore-festival.fr · 10 · Outils de production
-- Consignes : CONSIGNES_OUTILS_QG.md, section 1.
-- Les outils (anciens artefacts) sont rangés dans la base, jamais dans le dépôt public :
--   outils       : une ligne par outil (titre, onglet, rubrique, cible, page HTML) ;
--   outils_docs  : les documents de chaque outil (ce que l'outil appelait sa base), mis à jour en direct.
-- Aucune ligne d'outil ici : ce fichier est public, les outils sont créés par l'import (hors dépôt).
--
-- Droits :
--   lire un outil   : peut(rubrique, 'lecture', cible), ou une des rubriques de « aussi »
--                     (code seulement : l'onglet Technique ouvre le code de l'outil artistes) ;
--   lire ses docs   : peut(rubrique, 'lecture', cible) de l'outil (jamais par « aussi ») ;
--   écrire ses docs : peut(rubrique, 'ecriture', cible) ; le chemin « _fichiers » (plans, images) : admin seul ;
--   aucun document ne peut contenir un IBAN (clé « iban » non vide, à n'importe quel niveau) ;
--   écrire un outil : admin complet seulement.
-- Construction comme qg_acces : fonctions dans le schéma interne « droits », retirées à public et anon.
-- À appliquer par Claude dans claude.ai (REVOKE et ALTER PUBLICATION demandent une confirmation).

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.outils (
  id        text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  titre     text not null check (char_length(btrim(titre)) between 1 and 200),
  onglet    text not null check (onglet in ('tableau', 'plan', 'partenaires', 'activations', 'artistes', 'technique',
                                            'equipes', 'invitations', 'compta', 'association')),
  rubrique  text not null check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                                              'artistes_contrats', 'technique', 'equipes', 'invitations', 'compta', 'association')),
  cible     text check (cible is null or (cible = lower(btrim(cible)) and char_length(cible) between 1 and 120)),
  aussi     text[] not null default '{}'
            check (aussi <@ array['tableau', 'plan', 'partenaires', 'activations', 'artistes', 'technique',
                                  'equipes', 'invitations', 'compta', 'association']::text[]),
  ordre     integer not null default 100,
  html      text not null default '' check (octet_length(html) <= 8000000),
  page      boolean generated always as (html <> '') stored,   -- faux : outil de données seules (pas dans le menu)
  maj_le    timestamptz not null default now(),
  maj_par   text
);

create table public.outils_docs (
  id        uuid primary key default gen_random_uuid(),   -- clé interne : le temps réel ne diffuse que celle-ci à la suppression
  outil     text not null references public.outils (id) on update cascade on delete cascade,
  chemin    text not null check (chemin ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$'),
  doc_id    text not null check (char_length(doc_id) between 1 and 300),
  donnees   jsonb not null default '{}'::jsonb check (pg_column_size(donnees) <= 6000000),
  version   integer not null default 1,
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now(),
  maj_par   text,
  constraint outils_docs_cle unique (outil, chemin, doc_id)
);

-- ===========================================================================
-- 2. Qui peut quoi (schéma interne droits)
-- ===========================================================================

-- Outils dont la personne connectée peut lire ou écrire les documents (sans « aussi »)
create or replace function droits.outils_permis(p_niveau text default 'lecture')
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.outils o
   where droits.peut(o.rubrique, coalesce(p_niveau, 'lecture'), o.cible)
$$;

-- Outils que la personne connectée peut ouvrir (code et menu) : sa rubrique, ou une rubrique de « aussi »
create or replace function droits.outils_lisibles()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.outils o
   where droits.peut(o.rubrique, 'lecture', o.cible)
      or exists (select 1 from unnest(o.aussi) as r(rubrique) where droits.peut(r.rubrique, 'lecture', null))
$$;

-- Droit sur les documents d'un outil (pour la couche de compatibilité : lecture seule ou non)
create or replace function droits.peut_outil(p_outil text, p_niveau text default 'lecture')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select droits.peut(o.rubrique, coalesce(p_niveau, 'lecture'), o.cible)
                     from public.outils o where o.id = p_outil), false)
$$;

create or replace function public.peut_outil(p_outil text, p_niveau text default 'lecture')
returns boolean
language sql
stable
set search_path = ''
as $$ select droits.peut_outil(p_outil, p_niveau) $$;

-- ===========================================================================
-- 3. Version, auteur, journal
-- ===========================================================================
create or replace function droits.outils_docs_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.outil <> old.outil or new.chemin <> old.chemin or new.doc_id <> old.doc_id or new.id <> old.id then
      raise exception 'Un document ne change pas d''adresse : supprimez-le et recréez-le.';
    end if;
    new.version := old.version + 1;
    new.cree_le := old.cree_le;
  else
    new.version := 1;
    new.cree_le := now();
  end if;
  -- Jamais d'IBAN dans la base (note de frais : le champ reste dans le navigateur)
  -- (recherche dans le texte du document : couvre tous les niveaux, listes comprises ; jsonb s'écrit toujours "clé": valeur)
  if new.donnees::text ~* '"iban": "[^"]' then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create or replace function droits.outils_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : qui, quoi, quand, sans recopier le contenu (ni la page, ni les données)
create or replace function droits.outils_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_action  text := case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end;
  v_details jsonb;
begin
  if tg_table_name = 'outils_docs' then
    if tg_op = 'DELETE' then
      v_details := jsonb_build_object('outil', old.outil, 'chemin', old.chemin, 'doc_id', old.doc_id, 'version', old.version);
    else
      v_details := jsonb_build_object('outil', new.outil, 'chemin', new.chemin, 'doc_id', new.doc_id, 'version', new.version);
    end if;
  else
    if tg_op = 'DELETE' then
      v_details := jsonb_build_object('outil', old.id, 'titre', old.titre);
    elsif tg_op = 'INSERT' then
      v_details := jsonb_build_object('outil', new.id, 'titre', new.titre);
    else
      select jsonb_build_object('outil', new.id, 'champs', coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb))
        into v_details
        from jsonb_each(to_jsonb(new)) as n(cle, valeur)
       where n.cle not in ('maj_le', 'maj_par')
         and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    end if;
  end if;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, v_action, tg_table_name, v_details);
  return null;
end;
$$;

create trigger outils_avant      before insert or update on public.outils
  for each row execute function droits.outils_avant();
create trigger outils_journal    after insert or update or delete on public.outils
  for each row execute function droits.outils_journal();
create trigger outils_docs_avant before insert or update on public.outils_docs
  for each row execute function droits.outils_docs_avant();
create trigger outils_docs_journal after insert or update or delete on public.outils_docs
  for each row execute function droits.outils_journal();

-- ===========================================================================
-- 4. RLS
-- ===========================================================================
alter table public.outils enable row level security;
alter table public.outils_docs enable row level security;

create policy outils_lecture on public.outils for select to authenticated
  using (id in (select x from droits.outils_lisibles() as x));
create policy outils_ajout_admin on public.outils for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy outils_modif_admin on public.outils for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy outils_suppr_admin on public.outils for delete to authenticated
  using ((select public.est_admin_complet()));

create policy outils_docs_lecture on public.outils_docs for select to authenticated
  using (outil in (select x from droits.outils_permis('lecture') as x));
create policy outils_docs_ajout on public.outils_docs for insert to authenticated
  with check (outil in (select x from droits.outils_permis('ecriture') as x)
              and (chemin <> '_fichiers' or (select public.est_admin_complet())));
create policy outils_docs_modif on public.outils_docs for update to authenticated
  using (outil in (select x from droits.outils_permis('ecriture') as x)
         and (chemin <> '_fichiers' or (select public.est_admin_complet())))
  with check (outil in (select x from droits.outils_permis('ecriture') as x)
              and (chemin <> '_fichiers' or (select public.est_admin_complet())));
create policy outils_docs_suppr on public.outils_docs for delete to authenticated
  using (outil in (select x from droits.outils_permis('ecriture') as x)
         and (chemin <> '_fichiers' or (select public.est_admin_complet())));

-- Journal : les lignes des outils ne sont lues que par l'admin complet
-- (sinon toute personne qui voit les exposants verrait l'historique du budget, de la compta…)
create policy journal_outils_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('outils', 'outils_docs'));

-- ===========================================================================
-- 5. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function
  droits.outils_permis(text), droits.outils_lisibles(), droits.peut_outil(text, text),
  droits.outils_docs_avant(), droits.outils_avant(), droits.outils_journal(),
  public.peut_outil(text, text)
  from public, anon;

grant select, insert, update, delete on public.outils, public.outils_docs to authenticated;
grant execute on function
  droits.outils_permis(text), droits.outils_lisibles(), droits.peut_outil(text, text), public.peut_outil(text, text)
  to authenticated;

-- ===========================================================================
-- 6. Temps réel : tous les écrans se mettent à jour en direct (les règles RLS s'appliquent)
-- ===========================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;
alter publication supabase_realtime add table public.outils_docs;
