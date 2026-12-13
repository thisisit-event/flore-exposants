-- BP 2027 en écran natif du Dashboard (13/12/2026) : ce qui était écrit en dur dans le HTML de l'outil passe en base.
-- budget_etat : une seule ligne (banque, ventes Weezevent, prochain versement, réglages du simulateur, journal des points).
-- budget_operations : les opérations bancaires (anciennement const OPS). Lecture : Compta ou Tableau de bord ; écriture : Compta.
-- Aucune donnée dans ce fichier : le contenu est importé par script depuis l'ancien outil.

create table public.budget_etat (
  id           boolean primary key default true check (id),
  banque       numeric(12,2),
  banque_le    date,
  vendus       integer check (vendus >= 0),
  vendus_base  integer not null default 0 check (vendus_base >= 0),
  ventes_le    date,
  ca_depuis    numeric(12,2),
  weez_le      date,
  weez_montant numeric(12,2),
  simulateur   jsonb not null default '{}'::jsonb check (jsonb_typeof(simulateur) = 'object' and pg_column_size(simulateur) < 20000),
  journal      jsonb not null default '{}'::jsonb check (jsonb_typeof(journal) = 'object' and pg_column_size(journal) < 50000),
  maj_le       timestamptz not null default now(),
  maj_par      text
);
comment on table public.budget_etat is 'BP 2027 : banque, ventes, prochain versement Weezevent, réglages du simulateur partagés, journal des points de contrôle.';

create table public.budget_operations (
  id          uuid primary key default gen_random_uuid(),
  le          date not null,
  compte      text not null check (char_length(compte) between 1 and 40),
  libelle     text not null check (char_length(libelle) between 1 and 200),
  montant     numeric(12,2) not null,
  projet      text not null check (projet in ('FLORE', 'Association', 'Interne')),
  poste       text check (char_length(poste) <= 200),
  ligne       text check (ligne ~ '^[A-Z][0-9A-Z]{1,4}$'),
  commentaire text check (char_length(commentaire) <= 1000),
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index budget_operations_le on public.budget_operations (le desc);
comment on table public.budget_operations is 'Opérations bancaires classées (projet, poste, ligne du BP).';

create or replace function droits.budget_maj()
returns trigger language plpgsql set search_path = ''
as $$ begin new.maj_le := now(); new.maj_par := coalesce(public.email_connecte(), 'claude'); return new; end; $$;
create trigger budget_etat_maj before insert or update on public.budget_etat for each row execute function droits.budget_maj();
create trigger budget_operations_maj before insert or update on public.budget_operations for each row execute function droits.budget_maj();
revoke execute on function droits.budget_maj() from public, anon, authenticated;

alter table public.budget_etat enable row level security;
alter table public.budget_operations enable row level security;
create policy budget_etat_lecture on public.budget_etat for select to authenticated
  using ((select public.peut('compta', 'lecture')) or (select public.peut('tableau', 'lecture')));
create policy budget_etat_modif on public.budget_etat for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
create policy budget_ops_lecture on public.budget_operations for select to authenticated using ((select public.peut('compta', 'lecture')));
create policy budget_ops_ajout on public.budget_operations for insert to authenticated with check ((select public.peut('compta', 'ecriture')));
create policy budget_ops_modif on public.budget_operations for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
create policy budget_ops_suppr on public.budget_operations for delete to authenticated using ((select public.peut('compta', 'ecriture')));
revoke all on table public.budget_etat, public.budget_operations from public, anon, authenticated;
grant select, update on public.budget_etat to authenticated;
grant select, insert, update, delete on public.budget_operations to authenticated;
grant all on public.budget_etat, public.budget_operations to service_role;
insert into public.budget_etat (id) values (true) on conflict do nothing;
