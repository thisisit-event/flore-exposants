-- Raccourcis du QG : des liens vers les outils extérieurs (messagerie, comptabilité, signature, statistiques, stockage),
-- affichés en haut de l'onglet concerné. Demande de Morgan du 11/12/2026.
-- Rangés en base et non dans le dépôt : le dépôt du QG est public et ces adresses portent les identifiants des comptes.
-- Lecture : l'admin complet voit tout ; un membre ne voit que les raccourcis non réservés de ses rubriques
-- (ex. la visite 360° du site pour Ainterexpo). Écriture : admin complet seulement. Rien pour anon.

create table public.raccourcis (
  id         uuid primary key default gen_random_uuid(),
  onglet     text not null check (onglet ~ '^[a-z_-]{2,40}$'),          -- identifiant de l'onglet du QG (tableau, compta, options…)
  rubrique   text not null check (rubrique = any (droits.rubriques_qg())), -- rubrique qui règle la lecture
  libelle    text not null check (char_length(btrim(libelle)) between 1 and 60),
  url        text not null check (char_length(url) <= 600 and url ~ '^https://[^[:space:]<>"]{4,}$'),
  admin_seul boolean not null default true,
  ordre      integer not null default 0,
  cree_le    timestamptz not null default now()
);
create index raccourcis_onglet on public.raccourcis (onglet, ordre);

alter table public.raccourcis enable row level security;
create policy raccourcis_lecture on public.raccourcis for select to authenticated
  using ((select public.est_admin_complet()) or (not admin_seul and (select public.peut(rubrique, 'lecture'))));
create policy raccourcis_ajout on public.raccourcis for insert to authenticated with check ((select public.est_admin_complet()));
create policy raccourcis_modif on public.raccourcis for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy raccourcis_suppr on public.raccourcis for delete to authenticated using ((select public.est_admin_complet()));

revoke all on table public.raccourcis from public, anon, authenticated;
grant select, insert, update, delete on public.raccourcis to authenticated;
grant all on public.raccourcis to service_role;

create trigger raccourcis_journal after insert or update or delete on public.raccourcis
  for each row execute function droits.journaliser();
