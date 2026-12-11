-- Prochaines actions de Morgan : une seule liste, affichée sur le Tableau de bord du QG. Demande de Morgan du 11/12/2026
-- (« il ne faut pas que j'aie trop de listes de partout ») : elle remplace la liste écrite en dur dans le Verdict du BP
-- et le « À faire » de l'onglet Marketing. Les actions portent des montants et des contrats : admin complet seulement,
-- en lecture comme en écriture. Rien pour anon. Les données ne sont pas dans le dépôt : elles sont saisies en base.
-- Une action faite garde sa date (fait_le) ; une action jetée part dans la corbeille (supprime_le), purgée après 30 jours.

create table public.actions (
  id          uuid primary key default gen_random_uuid(),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  detail      text check (detail is null or char_length(detail) <= 1500),
  echeance    date,
  lien        text check (lien is null or (char_length(lien) <= 300 and lien ~ '^(#/[a-z0-9_/-]{0,80}|https://[^[:space:]<>"]{4,})$')),
  source      text not null default 'morgan' check (source in ('morgan', 'bp', 'marketing', 'claude')),
  ordre       integer not null default 0,
  fait_le     timestamptz,
  supprime_le timestamptz,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now()
);
create index actions_ouvertes on public.actions (echeance nulls last, ordre) where fait_le is null and supprime_le is null;

create or replace function droits.actions_maj() returns trigger language plpgsql set search_path = '' as $$
begin new.maj_le := now(); return new; end; $$;
create trigger actions_maj before update on public.actions for each row execute function droits.actions_maj();

alter table public.actions enable row level security;
create policy actions_lecture on public.actions for select to authenticated using ((select public.est_admin_complet()));
create policy actions_ajout on public.actions for insert to authenticated with check ((select public.est_admin_complet()));
create policy actions_modif on public.actions for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy actions_suppr on public.actions for delete to authenticated using ((select public.est_admin_complet()));

revoke all on table public.actions from public, anon, authenticated;
grant select, insert, update, delete on public.actions to authenticated;
grant all on public.actions to service_role;

create trigger actions_journal after insert or update or delete on public.actions
  for each row execute function droits.journaliser();

create or replace function public.actions_purger() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; begin
  if not public.est_admin_complet() then raise exception 'Réservé à un admin complet.' using errcode = '42501'; end if;
  delete from public.actions where supprime_le is not null and supprime_le < now() - interval '30 days';
  get diagnostics n = row_count; return n; end; $$;
revoke all on function public.actions_purger() from public, anon;
grant execute on function public.actions_purger() to authenticated;

comment on table public.actions is 'Prochaines actions de Morgan (Tableau de bord) : admin complet seulement.';
