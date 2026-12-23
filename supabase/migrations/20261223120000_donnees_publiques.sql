-- Onglet « Les chiffres » des espaces exposant, partenaire et presse (demande de Morgan du 23/12/2026).
-- Une seule ligne de chiffres agrégés et anonymes (Instagram, billetterie), préparée et mise à jour
-- par le robot de Claude le 1er et le 15 de chaque mois, avec la clé secrète.
-- Règles de contenu (tenues par le robot, pas par la base) : aucune donnée personnelle, jamais un groupe
-- de moins de 5 personnes, billets en paliers, jamais d'argent (budget pub, recettes, montants partenaires).

create table if not exists public.donnees_publiques (
  id      boolean primary key default true check (id),
  donnees jsonb not null default '{}'::jsonb
          check (jsonb_typeof(donnees) = 'object' and octet_length(donnees::text) <= 30000),
  maj_le  timestamptz not null default now(),
  maj_par text check (char_length(maj_par) <= 80)
);

alter table public.donnees_publiques enable row level security;
revoke all on public.donnees_publiques from public, anon, authenticated;
-- Aucune règle d'accès : personne ne lit ni n'écrit la table en direct, sauf la clé secrète.

insert into public.donnees_publiques (id) values (true) on conflict (id) do nothing;

-- Lecture : un exposant à l'accès ouvert, un partenaire à l'accès ouvert, un journaliste dont l'espace est ouvert,
-- ou un admin complet (aperçu). Rien pour anon ni pour un compte quelconque.
create or replace function public.donnees_publiques_lire()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when public.mon_exposant_id() is not null
             or droits.mon_partenaire_id() is not null
             or droits.mon_email_presse() is not null
             or public.est_admin_complet()
           then (select jsonb_build_object('donnees', d.donnees, 'maj_le', d.maj_le)
                   from public.donnees_publiques d where d.id)
         end
$$;

revoke execute on function public.donnees_publiques_lire() from public, anon;
grant execute on function public.donnees_publiques_lire() to authenticated;
