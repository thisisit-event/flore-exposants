-- FLORE 2027 · QG · Corbeille des raccourcis (« Applications ») : demande de Morgan du 11/12/2026,
-- « une croix + une confirmation de suppression et une corbeille de 30 jours avant suppression définitive ».
-- Un raccourci jeté garde sa ligne avec la date de mise à la corbeille : l'admin peut le restaurer pendant 30 jours,
-- les membres ne le voient plus. Passé 30 jours, raccourcis_purger() l'efface pour de bon (appelée par le QG à l'ouverture).

alter table public.raccourcis add column if not exists supprime_le timestamptz;
create index if not exists raccourcis_corbeille on public.raccourcis (supprime_le) where supprime_le is not null;

-- Lecture : l'admin complet voit tout (corbeille comprise) ; un membre ne voit jamais un raccourci jeté
drop policy if exists raccourcis_lecture on public.raccourcis;
create policy raccourcis_lecture on public.raccourcis for select to authenticated
  using ((select public.est_admin_complet()) or (supprime_le is null and not admin_seul and (select public.peut(rubrique, 'lecture'))));

-- Purge des raccourcis jetés depuis plus de 30 jours (admin complet seulement) ; renvoie le nombre effacé
create or replace function public.raccourcis_purger()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à un admin complet.' using errcode = '42501';
  end if;
  delete from public.raccourcis where supprime_le is not null and supprime_le < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.raccourcis_purger() from public, anon;
grant execute on function public.raccourcis_purger() to authenticated;
