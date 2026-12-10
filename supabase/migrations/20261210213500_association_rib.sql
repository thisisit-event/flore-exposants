-- FLORE 2027 · QG · RIB de l'association, à copier d'un clic (décision de Morgan du 10/12/2026)
-- Seule table où l'IBAN complet de l'association est autorisé. Lecture et écriture : admins complets seulement.
-- Aucun journal sur cette table (le journal ne doit jamais contenir d'IBAN). L'IBAN personnel des notes de frais reste hors base.

create table if not exists public.association_rib (
  id         uuid primary key default gen_random_uuid(),
  libelle    text not null check (char_length(libelle) between 1 and 120),
  banque     text not null check (char_length(banque) between 1 and 120),
  titulaire  text not null default 'MG ENTERTAINMENT' check (char_length(titulaire) between 1 and 120),
  iban       text not null,
  bic        text,
  principal  boolean not null default false,
  actif      boolean not null default true,
  ordre      integer not null default 0,
  maj_le     timestamptz not null default now(),
  maj_par    text
);

create unique index if not exists association_rib_un_principal on public.association_rib (principal) where principal and actif;

create or replace function droits.association_rib_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v text;
  n text := '';
  c text;
  i int;
begin
  new.iban := upper(regexp_replace(coalesce(new.iban, ''), '\s', '', 'g'));
  if new.iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then
    raise exception 'IBAN : format invalide.' using errcode = '22023';
  end if;
  -- clé de contrôle (modulo 97)
  v := substr(new.iban, 5) || substr(new.iban, 1, 4);
  for i in 1 .. char_length(v) loop
    c := substr(v, i, 1);
    n := n || case when c ~ '[0-9]' then c else (ascii(c) - 55)::text end;
  end loop;
  if (n::numeric % 97) <> 1 then
    raise exception 'IBAN : clé de contrôle fausse.' using errcode = '22023';
  end if;
  if new.bic is not null then
    new.bic := nullif(upper(regexp_replace(new.bic, '\s', '', 'g')), '');
    if new.bic is not null and new.bic !~ '^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$' then
      raise exception 'BIC : format invalide.' using errcode = '22023';
    end if;
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'service');
  return new;
end $$;

drop trigger if exists association_rib_a_controler on public.association_rib;
create trigger association_rib_a_controler before insert or update on public.association_rib
  for each row execute function droits.association_rib_controler();

alter table public.association_rib enable row level security;

create policy association_rib_lecture on public.association_rib for select to authenticated
  using ((select public.est_admin_complet()));
create policy association_rib_ajout on public.association_rib for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy association_rib_modif on public.association_rib for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy association_rib_suppr on public.association_rib for delete to authenticated
  using ((select public.est_admin_complet()));

revoke all on public.association_rib from anon, public;
grant select, insert, update, delete on public.association_rib to authenticated;
grant all on public.association_rib to service_role;
revoke execute on function droits.association_rib_controler() from public, anon;
grant execute on function droits.association_rib_controler() to authenticated, service_role;
