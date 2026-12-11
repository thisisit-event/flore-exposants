-- FLORE 2027 · QG · Relations presse : la stratégie de contact (onglet Relations presse, rubrique « presse »)
-- Pour qu'une personne extérieure (attachée de presse, bénévole RP) mène les relations presse depuis le QG avec la seule
-- rubrique « presse » : chaque média reçoit sa zone (ville, département ou pays), sa région, sa vague de contact, l'angle
-- proposé et la personne qui le suit ; les vagues de contact (plan daté : cibles, message) ont leur table.
-- Mêmes droits que les autres tables presse : lecture et écriture par la rubrique, journal. Aucune donnée ici.

create table if not exists public.presse_vagues (
  id        uuid primary key default gen_random_uuid(),
  numero    smallint not null unique check (numero between 1 and 20),
  titre     text not null check (char_length(btrim(titre)) between 1 and 160),
  debut     date,
  fin       date,
  cibles    text check (char_length(cibles) <= 300),
  message   text check (char_length(message) <= 2000),
  statut    text not null default 'prevue' check (statut in ('prevue', 'en_cours', 'terminee')),
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now(),
  maj_par   text,
  check (fin is null or debut is null or fin >= debut)
);
comment on table public.presse_vagues is 'Relations presse : plan de contact par vagues datées (cibles, message clé). Rubrique presse.';

alter table public.presse_medias
  add column if not exists zone      text check (zone is null or char_length(btrim(zone)) between 1 and 80),
  add column if not exists region    text check (region is null or char_length(btrim(region)) between 1 and 80),
  add column if not exists vague     smallint references public.presse_vagues (numero) on update cascade on delete set null,
  add column if not exists angle     text check (char_length(angle) <= 500),
  add column if not exists suivi_par text check (char_length(suivi_par) <= 120);
create index if not exists presse_medias_portee on public.presse_medias (portee, region, zone);
create index if not exists presse_medias_vague on public.presse_medias (vague);

alter table public.presse_vagues enable row level security;
create policy presse_vagues_lecture on public.presse_vagues for select to authenticated using ((select public.peut('presse', 'lecture')));
create policy presse_vagues_ajout on public.presse_vagues for insert to authenticated with check ((select public.peut('presse', 'ecriture')));
create policy presse_vagues_modif on public.presse_vagues for update to authenticated
  using ((select public.peut('presse', 'ecriture'))) with check ((select public.peut('presse', 'ecriture')));
create policy presse_vagues_suppr on public.presse_vagues for delete to authenticated using ((select public.peut('presse', 'ecriture')));
revoke all on table public.presse_vagues from public, anon, authenticated;
grant select, insert, update, delete on public.presse_vagues to authenticated;
grant all on public.presse_vagues to service_role;
create trigger presse_vagues_avant before insert or update on public.presse_vagues for each row execute function droits.socle_avant();
create trigger presse_vagues_journal after insert or update or delete on public.presse_vagues for each row execute function droits.socle_journal();
