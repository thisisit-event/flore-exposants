-- QG · Nouveautés exposants (demande de Morgan du 13/12) : chaque membre de FLORE voit, par exposant, ce qui a bougé
-- depuis SA dernière visite de la fiche (le journal dit déjà ce que l'exposant a fait ; il manquait « vu par moi »).
-- Une ligne par personne et par exposant. Chacun ne lit et n'écrit que ses propres lignes, seulement s'il est de
-- l'équipe (admins). Rien pour anon. L'e-mail est toujours celui de la session, jamais celui envoyé par l'écran.
create table public.exposants_vus (
  email        text not null,
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  vu_le        timestamptz not null default now(),
  primary key (email, exposant_id)
);

create or replace function prive.exposants_vus_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := public.email_connecte();
  if new.email is null then
    raise exception 'Session requise.';
  end if;
  new.vu_le := now();
  return new;
end;
$$;
revoke execute on function prive.exposants_vus_avant() from public, anon, authenticated;

create trigger exposants_vus_avant before insert or update on public.exposants_vus
  for each row execute function prive.exposants_vus_avant();

alter table public.exposants_vus enable row level security;
create policy exposants_vus_les_miennes on public.exposants_vus for all to authenticated
  using (email = public.email_connecte() and public.est_admin())
  with check (email = public.email_connecte() and public.est_admin());

revoke all on public.exposants_vus from public, anon, authenticated;
grant select, insert, update, delete on public.exposants_vus to authenticated;
